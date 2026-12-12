"""Generate consistent fictional seed data, policy texts and searchable study PDFs."""
import json
from pathlib import Path

import pymupdf

ROOT = Path(__file__).parent
DATE = "2026-09-01"
departments = {
    "financial-aid": ("Financial Aid Office", "Emergency assistance and bursary guidance", "Student Services Centre, Room 102"),
    "student-accounts": ("Student Accounts", "Semester fees, payment schedules and extensions", "Administration Building, Room 114"),
    "academic-success": ("Academic Success Centre", "Mentoring, study skills and assessment guidance", "Library, Level 2"),
    "wellbeing": ("Wellbeing & Counselling", "Counselling appointments and wellbeing support", "Wellbeing Centre, Ground Floor"),
    "housing": ("Housing & Residence Life", "Residence applications, transfers and concerns", "Residence Office, Cedar Hall"),
    "accessibility": ("Accessibility Services", "Study and assessment accommodations", "Student Services Centre, Room 108"),
    "student-life": ("Student Life", "Peer connections and campus activities", "Students’ Union, Room 12"),
}

# id, title, category, department, policy, overview, eligibility, evidence, application
rows = [
    ("emergency-aid", "Emergency Financial Assistance", "financial", "financial-aid", "financial_assistance_policy",
     "Short-term hardship support for enrolled students facing an unexpected loss of income or an urgent essential expense.",
     "Currently enrolled students facing unexpected financial hardship can request a review. Supporting documents are needed before the review can proceed.",
     ["Student ID", "Evidence of income loss or unexpected essential expense", "Brief statement of circumstances"],
     ["Gather your supporting documents.", "Email the Financial Aid Office for the hardship review form.", "Return the form and documents as directed by the office."]),
    ("fee-instalments", "Semester Fee Instalments", "financial", "student-accounts", "semester_fee_installment_policy",
     "Request a payment schedule or ask about a short extension before your semester fee deadline.",
     "Currently enrolled students with an outstanding semester fee can request an instalment plan. Apply before the fee deadline. If the deadline has passed, ask Student Accounts about your options.",
     ["Student ID", "Current fee statement"],
     ["Email Student Accounts before the fee deadline.", "Include your fee statement and proposed instalment schedule.", "Wait for written confirmation before assuming the deadline or balance has changed."]),
    ("continuing-scholarship", "Continuing Student Scholarship", "financial", "financial-aid", "scholarship_policy",
     "Merit-based support for continuing students, assessed separately from emergency hardship assistance.",
     "Continuing students with a cumulative GPA of at least 3.40 on the 4.00 scale can apply during the published scholarship cycle.",
     ["Academic transcript", "Student ID"], ["Ask Financial Aid for the current application window.", "Submit the transcript and application during that window."]),
    ("academic-mentoring", "Academic Mentoring", "academic", "academic-success", "academic_support_handbook",
     "Meet with a mentor to create a realistic study plan and reconnect with coursework.",
     "All currently enrolled students can request academic mentoring. There is no minimum GPA requirement.",
     ["Student ID"], ["Email the Academic Success Centre to request a mentoring session.", "Share the courses or study habits you would like to work on."]),
    ("study-skills", "Study Skills Workshops", "academic", "academic-success", "academic_support_handbook",
     "Practical sessions on planning, focus, and preparing for assessments.",
     "Workshops are open to currently enrolled students, subject to availability.",
     [], ["Ask the Academic Success Centre for the workshop timetable.", "Register for an available session."]),
    ("assessment-support", "Assessment & Exam Support", "academic", "academic-success", "examination_policy",
     "Ask about extensions or deferred assessments when circumstances affect your studies.",
     "Enrolled students can request a review. Course-specific requirements apply and any adjustment must be confirmed in writing.",
     ["Course and assessment details", "Supporting evidence if requested"], ["Contact the Academic Success Centre as soon as you can.", "Ask which request form applies to your assessment."]),
    ("counselling", "Student Counselling", "wellbeing", "wellbeing", "student_wellbeing_handbook",
     "Confidential appointments with a qualified university counsellor for students who are feeling overwhelmed.",
     "Currently enrolled students can request an initial appointment.",
     [], ["Email or visit Wellbeing & Counselling to ask for an appointment.", "For immediate danger, contact local emergency services rather than waiting for a campus appointment."]),
    ("wellbeing-checkin", "Wellbeing Check-in", "wellbeing", "wellbeing", "student_wellbeing_handbook",
     "A first conversation about campus wellbeing support and the options available to you.",
     "Currently enrolled students may request a check-in.", [], ["Contact Wellbeing & Counselling to ask about the next available check-in."]),
    ("residence-assistance", "Campus Accommodation Support", "accommodation", "housing", "hostel_accommodation_policy",
     "Find help with applying for a room, changing rooms, or raising a residence concern.",
     "Enrolled students can apply for campus housing. Room changes depend on availability and review.",
     ["Student ID", "Current room details for transfer requests"], ["Contact the Residence Office for an application or room transfer form.", "Report urgent physical hazards to on-site staff."]),
    ("peer-connections", "Peer Connections Programme", "social", "student-life", "student_handbook",
     "Connect with trained student volunteers and learn about campus groups and activities.",
     "The programme is open to currently enrolled students.", [], ["Email Student Life for the peer connections interest form."]),
    ("accessibility-accommodations", "Accessibility Accommodations", "accessibility", "accessibility", "accessibility_support_policy",
     "Request individual accommodations for classes and assessments or discuss barriers to access.",
     "Currently enrolled students experiencing an accessibility barrier can request a consultation. Accessibility Services will confirm the evidence needed for formal accommodations.",
     ["Student ID", "Supporting documentation if requested"], ["Email Accessibility Services to request a confidential consultation.", "Discuss the barriers and options with an adviser."]),
    ("campus-service-directory", "Student Services Directory", "social", "student-life", "department_directory",
     "Find the office that handles your question and learn when it is open.",
     "Contact information is available to all signed-in campus users.", [], ["Open Help & Contacts and choose the department relevant to your question."]),
]
policy_info = {
    "financial_assistance_policy": ("Financial Assistance Policy", "Financial aid is assessed individually. An application does not guarantee funding or change your fee due date."),
    "semester_fee_installment_policy": ("Semester Fee Instalment Policy", "Extensions or instalments are effective only after written approval from Student Accounts. Keep a copy of the confirmed schedule."),
    "scholarship_policy": ("Continuing Student Scholarship Policy", "A scholarship application does not guarantee funding. Emergency assistance uses a separate application and criteria."),
    "academic_support_handbook": ("Academic Support Handbook", "A mentor can help with planning and study techniques. Assessment extensions are handled separately."),
    "student_wellbeing_handbook": ("Student Wellbeing Handbook", "Counselling is separate from academic assessment. Appointment availability varies. For immediate danger use local emergency services."),
    "hostel_accommodation_policy": ("Hostel & Accommodation Policy", "An application does not reserve a room. Obtain written confirmation before changing your housing arrangements."),
    "accessibility_support_policy": ("Accessibility Support Policy", "Formal accommodations are decided individually by Accessibility Services. Do not email private medical records unless the office gives you an approved submission route."),
    "student_handbook": ("Student Handbook", "Students can take part in campus groups and request individual guidance from Student Life."),
    "department_directory": ("Department Directory", "The destinations and email addresses below are fictional examples for the prototype."),
    "examination_policy": ("Examination & Assessment Policy", "Keep following current course instructions until an extension or deferred assessment is confirmed in writing."),
}
dept_data = [dict(id=key, name=name, description=description, email=key+"@northbridge.example", phone="", location=location, workingHours="Monday–Friday, 09:00–17:00") for key, (name, description, location) in departments.items()]
resources = []
for key, title, category, dept, policy, description, eligibility, documents, actions in rows:
    resources.append(dict(id=key, title=title, category=category, departmentId=dept, policyId=policy, description=description, eligibility=eligibility, requiredDocuments=documents, applicationProcedure=actions))
policies = []
for key, (title, limits) in policy_info.items():
    matching = [r for r in resources if r["policyId"] == key]
    policy = dict(id=key, title=title, category=matching[0]["category"], departmentId=matching[0]["departmentId"], effectiveDate=DATE, file=key+".txt")
    policies.append(policy)
    parts = [f"# {title}", f"Northbridge University · Fictional demonstration policy · Effective {DATE}."]
    for resource in matching:
        dept = next(d for d in dept_data if d["id"] == resource["departmentId"])
        parts += [f"## {resource['title']}", resource["description"], "## Eligibility", resource["eligibility"],
                  "## Required documents", "; ".join(resource["requiredDocuments"]) or "No documents are needed for the initial enquiry.",
                  "## How to apply", "\n".join(f"{i}. {action}" for i, action in enumerate(resource["applicationProcedure"], 1)),
                  "## Contact", f"{dept['name']} · {dept['email']} · {dept['location']} · {dept['workingHours']}."]
    if key == "department_directory":
        parts += [f"## {d['name']}\n{d['description']}. {d['email']} · {d['location']} · {d['workingHours']}." for d in dept_data]
    parts += ["## Limitations", limits]
    (ROOT / "university-policies" / policy["file"]).write_text("\n\n".join(parts)+"\n", encoding="utf-8")

def scheme(key, resource_id, policy_id, questions):
    resource = next(r for r in resources if r["id"] == resource_id)
    return dict(id=key, resourceId=resource_id, policyDocumentId=policy_id, title=resource["title"], description=resource["description"], questions=questions)

def boolean(key, wording, explanation, rule_type="condition"):
    return dict(id=key, question=wording, inputType="boolean", options=[], isRequired=True, operator="equals", expectedValue=True, explanation=explanation, ruleType=rule_type)

schemes = [
    scheme("emergency-financial-assistance", "emergency-aid", "financial_assistance_policy", [
        boolean("enrolled", "Are you currently enrolled at Northbridge University?", "Current university enrolment"),
        boolean("hardship", "Are you experiencing unexpected financial hardship?", "Unexpected financial hardship"),
        boolean("documents", "Do you have documents to support your request?", "Evidence of income loss or unexpected essential expenses", "evidence"),
    ]),
    scheme("semester-fee-instalments", "fee-instalments", "semester_fee_installment_policy", [
        boolean("enrolled", "Are you currently enrolled at Northbridge University?", "Current university enrolment"),
        boolean("outstanding", "Do you have an outstanding semester fee?", "Outstanding semester fee"),
        boolean("deadline", "Is your semester fee deadline still ahead?", "Request before the fee deadline"),
    ]),
    scheme("academic-mentoring", "academic-mentoring", "academic_support_handbook", [
        boolean("enrolled", "Are you currently enrolled at Northbridge University?", "Current university enrolment"),
    ]),
    scheme("accessibility-accommodations", "accessibility-accommodations", "accessibility_support_policy", [
        boolean("enrolled", "Are you currently enrolled at Northbridge University?", "Current university enrolment"),
        boolean("barrier", "Are you experiencing a barrier to accessing classes or assessments?", "Current accessibility barrier"),
    ]),
]
(ROOT / "catalog.json").write_text(json.dumps(dict(departments=dept_data, resources=resources, policies=policies, schemes=schemes), indent=2)+"\n", encoding="utf-8")

notes = {
    "operating_system_notes": ("Operating System Notes", [
        ("Process scheduling", "A scheduler chooses which ready process runs next. Round-robin scheduling gives each process a fixed time quantum. Short quanta improve responsiveness but increase context switching."),
        ("Deadlock", "A deadlock exists when a set of processes cannot continue because each waits for a resource held by another process in the set. The four necessary conditions are mutual exclusion, hold and wait, no preemption, and circular wait. A consistent resource-acquisition order prevents circular wait."),
    ]),
    "dbms_notes": ("Database Management Notes", [
        ("Transactions", "Atomicity means a transaction's changes succeed or fail together. Consistency means transactions preserve specified constraints. Isolation governs interactions among overlapping transactions. Durability means committed changes survive failures."),
        ("Indexes", "A B-tree index stores ordered keys and supports equality and range queries. Adding an index may speed up reads but adds work to inserts and updates."),
    ]),
    "computer_networks_notes": ("Computer Networks Notes", [
        ("Transport protocols", "TCP offers a reliable, ordered byte stream using acknowledgements and retransmissions. UDP sends independent datagrams without a guarantee of delivery or ordering."),
        ("DNS", "DNS resolves domain names to records such as IPv4 A records and IPv6 AAAA records. A caching resolver may reuse an answer until its time to live expires."),
    ]),
}
for filename, (title, pages) in notes.items():
    with pymupdf.open() as pdf:
        for heading, paragraph in pages:
            page = pdf.new_page()
            page.insert_text((55, 75), title, fontsize=22)
            page.insert_text((55, 122), heading, fontsize=16)
            page.insert_textbox((55, 150, 540, 400), paragraph, fontsize=12)
        pdf.save(ROOT / "sample-notes" / f"{filename}.pdf")
