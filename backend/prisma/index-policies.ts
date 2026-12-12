import { db } from '../src/config.js'
import { indexDocument } from '../src/documents.js'

async function main() {
  const documents = await db.document.findMany({
    where: {
      collection: 'UNIVERSITY',
      isPublished: true,
      deleting: false,
      indexingStatus: { not: 'COMPLETED' },
    },
    select: { id: true },
  })
  for (const { id } of documents) {
    try {
      const result = await indexDocument(id)
      console.log(`${id}: ${result.chunks} chunks indexed`)
    } catch (error) {
      console.error(`${id}: ${(error as Error).message}`)
      process.exitCode = 1
      if ((error as { code?: string }).code === 'AI_CONFIGURATION') break
    }
  }
  if (!documents.length) console.log('All published university documents are already indexed.')
}
main()
  .finally(() => db.$disconnect())
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
