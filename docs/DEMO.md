# ServiceNow PS 04 demonstration

## Problem

An enrolled student faces an unexpected loss of household income. The fee deadline is approaching, and the stress is making it harder to keep up with coursework. They must currently work out which campus office handles each problem, which policy is current, and what to do first. The challenge kickoff described fragmented services across 12 departments, a 40% rise in mental-health referrals, and a typical three-week first appointment wait. Those figures are scenario context.

## Solution and journey

Alex signs in to one portal, describes the situation, and receives separate leads for financial hardship, academic support, and wellbeing. Alex verifies the policy, completes a preliminary screening, and follows a saved checklist. They can also browse services and find campus contacts directly.

## Main demonstration

1. Open the student account and show the support categories on Overview.
2. Enter “My father recently lost his job. I cannot pay my semester fees, and because of this stress I cannot concentrate on my studies.” Use Ask CampusCare to open the assistant and submit the message.
3. Review the identified concerns. Open a cited source, show its excerpt, and open the authorised original. Show the selected resources and department contacts.
4. Open Emergency Financial Assistance in Eligibility Checker. Answer yes to enrolment and hardship. Show the extra information needed if evidence is unavailable, then answer yes to that question to show the preliminary positive result.
5. Return to the assistant, generate a plan, confirm and save it. Complete one step, reload the plan, and show that the completion persists.
6. End at Help & Contacts to show the human-support path.

## Secondary demonstration

In My Sources, upload `data/sample-notes/operating_system_notes.pdf` and check that its indexing finishes. Select it, ask “What is deadlock according to my notes?”, and open the citation for page 2. Demonstrate using the second student account that the document remains private.

## Expected impact

The experience is designed to reduce the time and effort a student spends searching for the right office, policy or first action. Measure time to identify the right next step, whether a student can verify a claim, and how many choose to save a plan during user testing. Do not infer referral or appointment outcomes from prototype checks.

## Verified in the private preview

The browser walkthrough passed for sign-in, support browsing, policy preview, the eligibility checker, human-support navigation, source upload and removal, and the administrator's questionnaire preview. The database and API tests verified source isolation and persisted plan progress with fixtures. A live OpenAI key and configured Supabase services are required to run the full AI-based pitch scenario and record live RAG evaluation results.
