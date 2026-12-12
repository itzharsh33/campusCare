import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluate } from './eligibility.js'
import { roadmap, immediateSafety } from './ai.js'
import { validUpload } from './documents.js'

const questions = [
  {
    id: 'enrolment',
    question: 'Are you enrolled?',
    inputType: 'boolean',
    options: [],
    isRequired: true,
  },
  {
    id: 'income',
    question: 'What is your household income?',
    inputType: 'number',
    options: [],
    isRequired: true,
  },
  {
    id: 'evidence',
    question: 'Do you have proof?',
    inputType: 'select',
    options: ['yes', 'no'],
    isRequired: true,
  },
]
const rules = [
  {
    questionId: 'enrolment',
    operator: 'equals',
    expectedValue: true,
    explanation: 'Enrolled',
    ruleType: 'condition',
  },
  {
    questionId: 'income',
    operator: 'less_than_or_equal',
    expectedValue: 1200,
    explanation: 'Income limit',
    ruleType: 'condition',
  },
  {
    questionId: 'evidence',
    operator: 'in',
    expectedValue: ['yes'],
    explanation: 'Supporting evidence',
    ruleType: 'evidence',
  },
]
test('determines eligibility using typed comparisons and evidence rules', () => {
  assert.equal(
    evaluate(questions, rules, { enrolment: true, income: 1200, evidence: 'yes' }).outcome,
    'POTENTIALLY_ELIGIBLE',
  )
  assert.equal(
    evaluate(questions, rules, { enrolment: true, income: 1200, evidence: 'no' }).outcome,
    'MORE_INFORMATION',
  )
  assert.equal(
    evaluate(questions, rules, { enrolment: true, income: 1250, evidence: 'yes' }).outcome,
    'CONDITIONS_NOT_MET',
  )
  assert.deepEqual(evaluate(questions, rules, { enrolment: true }).missing, [
    'What is your household income?',
    'Do you have proof?',
  ])
  assert.throws(() => evaluate(questions, rules, { enrolment: 'true' }), /question type/)
  assert.throws(() => evaluate(questions, rules, { forged: true }), /questionnaire/)
})
test('uses file content as well as filename when validating uploads', () => {
  assert.equal(validUpload('notes.pdf', Buffer.from('%PDF-1.7')).mime, 'application/pdf')
  assert.equal(validUpload('notes.txt', Buffer.from('A UTF-8 note')).mime, 'text/plain')
  assert.throws(() => validUpload('wrong.pdf', Buffer.from('not a pdf')), /valid text-searchable/)
  assert.throws(
    () => validUpload('archive.docx', Buffer.from('PK\u0003\u0004 unrelated ZIP')),
    /valid text-searchable/,
  )
})
test('rejects incomplete generated plan responses', () => {
  const base = {
    title: 'Plan',
    summary: 'Start here',
    steps: [
      {
        title: 'Action',
        description: 'Read the policy',
        category: 'academic',
        resourceId: 'resource',
        actions: ['Review policy'],
        sourceReferences: [],
      },
    ],
  }
  assert.equal(roadmap.safeParse(base).success, false)
  base.steps[0]!.sourceReferences = [
    {
      sourceId: 'S1',
      documentId: 'policy',
      documentTitle: 'Policy',
      excerpt: 'Current students may apply.',
    },
  ] as never[]
  assert.equal(roadmap.safeParse(base).success, true)
})
test('immediate safety path responds to serious statements independently of AI', () => {
  assert.equal(immediateSafety('I want to end my life'), true)
  assert.equal(immediateSafety('I am stressed about my exam'), false)
})
