export type User = { id: string; name: string; email: string; role: 'STUDENT' | 'ADMIN' }
export type Department = {
  id: string
  name: string
  description: string
  email: string
  phone: string
  location: string
  workingHours: string
  isActive: boolean
}
export type Source = {
  id: string
  title: string
  originalFileName: string
  mimeType: string
  category?: string
  departmentId?: string
  effectiveDate?: string
  createdAt: string
  indexingStatus: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED'
  indexingError?: string
  isPublished: boolean
  deleting?: boolean
  pageCount?: number
  _count?: { chunks: number }
}
export type Resource = {
  id: string
  title: string
  description: string
  category: string
  departmentId: string
  department: Department
  eligibility: string
  applicationProcedure: string[]
  requiredDocuments: string[]
  isActive: boolean
  documents: { document: Source; documentId?: string }[]
  schemes: { id: string; title: string }[]
}
export type Citation = {
  sourceId: string
  documentId: string
  documentTitle: string
  pageNumber?: number | null
  sectionHeading?: string | null
  excerpt: string
}
export type Concern = { category: string; description: string }
export type Answer = {
  answer: string
  concerns: Concern[]
  clarificationRequired: boolean
  citations: Citation[]
  resourceIds: string[]
  nextSteps: string[]
  insufficientEvidence: boolean
  urgent: boolean
  resources?: Resource[]
}
export type Step = {
  id?: string
  title: string
  description: string
  category: string
  resourceId?: string | null
  actions: string[]
  sourceReferences: Citation[]
  isCompleted?: boolean
}
export type Plan = { id?: string; title: string; summary: string; steps: Step[] }
export type Draft = Plan & { token: string }
export type Question = {
  id: string
  question: string
  inputType: 'boolean' | 'number' | 'select'
  options: (string | number | boolean)[]
  isRequired: boolean
}
export type Scheme = {
  id: string
  title: string
  description: string
  resourceId: string
  resource: Resource
  policyDocumentId: string
  policyDocument: Source | null
  isActive: boolean
  questions: Question[]
  rules?: {
    id?: string
    questionId: string
    operator: string
    expectedValue: unknown
    explanation: string
    ruleType: string
  }[]
}
export type EligibilityResult = {
  outcome: 'POTENTIALLY_ELIGIBLE' | 'MORE_INFORMATION' | 'CONDITIONS_NOT_MET'
  satisfied: string[]
  unsatisfied: string[]
  missing: string[]
  requiredDocuments: string[]
  applicationProcedure: string[]
  policy: Source
}
