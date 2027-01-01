import type { ApplicationRecord, ProfileSettings } from '../models';

export type OutreachTemplateId = 'referral' | 'cold_email' | 'follow_up' | 'recruiter_dm';

export interface OutreachTemplateOutput {
  id: OutreachTemplateId;
  title: string;
  subject: string;
  body: string;
}

/**
 * Profile-driven outreach templates using user's actual profile & passingYear.
 * Never hardcodes any persona name or stale graduation year.
 */
export function buildOutreachTemplates(
  profile: ProfileSettings,
  displayName: string,
  app?: ApplicationRecord | null
): OutreachTemplateOutput[] {
  const name = profile.name.trim() || displayName || 'Your Name';
  const passingYear = profile.passingYear || 2028;
  const institution = profile.institution.trim() || '[Your College]';
  const course = profile.course.trim() || '[Your Degree / Branch]';
  const offerNote = profile.offerTarget.trim() ? ` (target: ${profile.offerTarget.trim()})` : '';
  const company = app?.company || '[Company]';
  const role = app?.role || '[Role / Intern Title]';
  const jobLink = app?.jobUrl || '[Job Link]';
  const contact = app?.contactName || '[Name]';
  const appliedDate = app?.appliedAtDate || '[Applied Date]';

  return [
    {
      id: 'referral',
      title: 'Referral Request',
      subject: `Referral request — ${role} at ${company} (Batch ${passingYear})`,
      body: `Hi ${contact},\n\nI'm ${name}, a ${course} student at ${institution} (graduating ${passingYear}). I came across the ${role} opening at ${company} and would love to be considered for a referral.\n\nRole link: ${jobLink}\n\nQuick highlights:\n- Strong DSA practice and core CS fundamentals (OS, DBMS, CN, SQL)\n- Full-stack project work ready to share on GitHub\n- Resume attached / available at [Resume Link]\n\nThanks for your time — completely understand if you're busy.\n\nBest,\n${name}`
    },
    {
      id: 'cold_email',
      title: 'Cold Email (Hiring Manager / Engineer)',
      subject: `${course} (${passingYear}) interested in ${role} at ${company}`,
      body: `Hi ${contact},\n\nMy name is ${name}, currently pursuing ${course} at ${institution} (Class of ${passingYear}). I'm reaching out regarding the ${role} role at ${company}${offerNote}.\n\nI've been preparing systematically across DSA, MERN development, SQL, and system fundamentals, and built projects I'd be happy to walk you through.\n\nResume: [Resume Link]\nGitHub: [GitHub Link]\nRole link: ${jobLink}\n\nWould you be open to a quick chat or forwarding my profile to the hiring team?\n\nThank you,\n${name}`
    },
    {
      id: 'follow_up',
      title: '5-Day Follow-Up',
      subject: `Following up — ${role} application at ${company}`,
      body: `Hi ${contact},\n\nJust gently following up on my note from ${appliedDate} regarding the ${role} opening at ${company}.\n\nI remain very interested in the team and happy to share any additional details or project links if helpful. Resume: [Resume Link]\n\nThanks again for your time!\n\nBest,\n${name}`
    },
    {
      id: 'recruiter_dm',
      title: 'Recruiter Short Message',
      subject: `${role} at ${company} — ${name} (${passingYear})`,
      body: `Hi ${contact} — I'm ${name} (${course}, ${institution}, ${passingYear} batch). I applied for ${role} at ${company} (${jobLink}). Happy to share my resume & GitHub if my profile looks relevant!`
    }
  ];
}
