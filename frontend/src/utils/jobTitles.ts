/**
 * Common positions at ZCC and in similar NGOs, offered as suggestions wherever
 * a job title or position is typed (appraisals, the Employee Directory).
 * Suggestions only: any other title may still be typed in.
 *
 * Groups follow who approves the holder's performance appraisal:
 *   Heads of Department      → the General Secretary (or the Super Admin)
 *   Department Leads         → their Head of Department
 *   everyone else            → their Department Lead or Head of Department
 * See appraisalApproverFor below, which mirrors titleTier in the backend's
 * appraisal.service.js.
 */
export const JOB_TITLE_GROUPS: { group: string; titles: string[] }[] = [
  {
    group: 'Executive',
    titles: ['General Secretary'],
  },
  {
    group: 'Heads of Department (approved by the General Secretary)',
    titles: [
      'Head of Department',
      'Head of Programs',
      'Head of Finance and Administration',
      'Head of Human Resources',
      'Deputy General Secretary',
    ],
  },
  {
    group: 'Department Leads (approved by the Head of Department)',
    titles: [
      'Department Lead',
      'Programs Lead',
      'Projects Lead',
      'Finance Lead',
      'M&E Lead',
      'Team Lead',
    ],
  },
  {
    group: 'Management',
    titles: [
      'Programs Manager',
      'Project Manager',
      'Finance Manager',
      'Project Coordinator',
    ],
  },
  {
    group: 'Programmes',
    titles: [
      'Projects Officer',
      'Senior Projects Officer',
      'Programs Officer',
      'Senior Programs Officer',
      'Project Officer',
      'Field Officer',
      'Community Development Officer',
      'Community Mobiliser',
      'Gender Officer',
      'Advocacy Officer',
      'Peacebuilding Officer',
      'Humanitarian Officer',
      'Disaster Risk Reduction Officer',
      'Livelihoods Officer',
      'Food Security Officer',
      'WASH Officer',
      'Health Officer',
      'Youth Officer',
      'Protection Officer',
      'Child Protection Officer',
      'Safeguarding Officer',
      'Climate Justice Officer',
      'Theology Officer',
      'Ecumenical Officer',
      'Social Worker',
      'Counsellor',
      'Project Assistant',
      'Program Assistant',
    ],
  },
  {
    group: 'Monitoring & Evaluation',
    titles: [
      'M&E Manager',
      'M&E Officer',
      'M&E Assistant',
      'MEAL Officer',
      'Data Officer',
      'Data Entry Clerk',
      'Research Officer',
      'Knowledge Management Officer',
    ],
  },
  {
    group: 'Finance',
    titles: [
      'Accountant',
      'Finance Officer',
      'Accounts Officer',
      'Accounts Clerk',
      'Accounts Assistant',
      'Finance Assistant',
      'Payroll Officer',
      'Cashier',
      'Grants Officer',
      'Compliance Officer',
      'Internal Auditor',
    ],
  },
  {
    group: 'Procurement & Logistics',
    titles: [
      'Procurement Officer',
      'Procurement Assistant',
      'Logistics Officer',
      'Stores Clerk',
      'Fleet Officer',
    ],
  },
  {
    group: 'Administration & HR',
    titles: [
      'Human Resources Officer',
      'Human Resources Assistant',
      'Administration Officer',
      'Administrative Assistant',
      'Executive Assistant',
      'Personal Assistant',
      'Records Clerk',
      'Receptionist',
      'Office Assistant',
    ],
  },
  {
    group: 'Communications & Resource Mobilisation',
    titles: [
      'Communications Officer',
      'Information Officer',
      'Media Officer',
      'Social Media Officer',
      'Resource Mobilisation Officer',
      'Fundraising Officer',
      'Partnerships Officer',
    ],
  },
  {
    group: 'IT',
    titles: ['IT Officer', 'IT Assistant', 'IT Support Technician', 'Systems Administrator', 'Database Administrator'],
  },
  {
    group: 'Support',
    titles: ['Driver', 'Security Guard', 'Cleaner', 'General Hand', 'Messenger', 'Gardener', 'Caretaker', 'Cook'],
  },
  {
    group: 'Interns & volunteers',
    titles: [
      'Programs Intern',
      'Project Intern',
      'Accounts Intern',
      'IT Intern',
      'Communications Intern',
      'HR Intern',
      'Intern',
      'Graduate Trainee',
      'Attachment Student',
      'Volunteer',
    ],
  },
];

/** Flat list, each title once, with its group for grouped pickers. */
export const JOB_TITLES: { title: string; group: string }[] = JOB_TITLE_GROUPS.flatMap(({ group, titles }) =>
  titles.map((title) => ({ title, group }))
);

/** 'HOD' | 'LEAD' | null from a job title — the same rule as the backend's titleTier. */
export const titleTier = (title: string | null | undefined): 'HOD' | 'LEAD' | null => {
  const t = String(title || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (!t) return null;
  if (t.startsWith('head of ') || t === 'hod' || t === 'deputy general secretary') return 'HOD';
  if (t === 'lead' || t.endsWith(' lead')) return 'LEAD';
  return null;
};

/**
 * Who approves the appraisal of someone with this title (and system role, which
 * wins when it ranks higher). Shown as a hint under the Position field.
 */
export const appraisalApproverFor = (title: string | null | undefined, role?: string | null): string => {
  const tier = titleTier(title);
  if (role === 'ADMIN' || role === 'HEAD_OF_PROGRAMS' || tier === 'HOD') return 'the General Secretary';
  if (role === 'PROGRAM_LEAD' || tier === 'LEAD') return 'your Head of Department';
  return 'your Department Lead or Head of Department';
};
