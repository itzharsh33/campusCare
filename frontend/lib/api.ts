export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message)
  }
}
export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const multipart = options.body instanceof FormData
  const response = await fetch(`/api${path}`, {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers: {
      'X-CampusCare-Request': '1',
      ...(!multipart && options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body:
      options.body === undefined
        ? undefined
        : multipart
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok)
    throw new ApiError(
      result?.error?.message || 'CampusCare is temporarily unavailable. Please try again.',
      response.status,
    )
  return result.data as T
}

export function upload<T>(path: string, body: FormData, progress: (value: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('POST', `/api${path}`)
    request.setRequestHeader('X-CampusCare-Request', '1')
    request.responseType = 'json'
    request.timeout = 135_000
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round((event.loaded * 100) / event.total))
    }
    request.onload = () =>
      request.status >= 200 && request.status < 300
        ? resolve(request.response.data as T)
        : reject(
            new ApiError(
              request.response?.error?.message || 'Upload failed. Try again.',
              request.status,
            ),
          )
    request.onerror = request.ontimeout = () =>
      reject(new Error('The upload did not finish. Check the document list before retrying.'))
    request.send(body)
  })
}
