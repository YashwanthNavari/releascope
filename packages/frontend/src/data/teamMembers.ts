export interface TeamMemberLinks {
  github?: string;
  linkedin?: string;
  portfolio?: string;
  venture?: {
    label: string;
    url: string;
  };
}

export interface TeamMemberSkillGroup {
  category: string;
  items: string[];
}

export interface TeamMemberProject {
  name: string;
  category: string;
  description: string;
  technologies: string[];
  repoUrl?: string;
  demoUrl?: string;
}

export interface TeamMemberExperience {
  organization: string;
  role?: string;
  note: string;
}

export interface TeamMemberAchievement {
  title: string;
  attribution: string;
  sourceNote: string;
}

export interface TeamMember {
  slug: string;
  name: string;
  handle: string;
  initials: string;
  image?: string;
  shortIntroduction: string;
  links: TeamMemberLinks;
  biography: string[];
  education: string[];
  domains: string[];
  skillGroups: TeamMemberSkillGroup[];
  projects: TeamMemberProject[];
  experience: TeamMemberExperience[];
  achievements: TeamMemberAchievement[];
}

/**
 * Verified Build Bros (CBFR26) team directory.
 *
 * Only factual fields directly verified from committed repository assets
 * (packages/frontend/public/team/*.png), existing tests, and Git history
 * are populated here. Unverified biography, education, skills, projects,
 * experience, achievements, and external social links are intentionally left
 * empty until supplied directly by each team member.
 */
export const TEAM_MEMBERS: TeamMember[] = [
  {
    slug: 'rishvin-reddy',
    name: 'Rishvin Reddy',
    handle: '@RishvinReddy',
    initials: 'RR',
    image: '/team/rishvin-reddy.png',
    shortIntroduction: 'Build Bros contributor on Releascope for Winter Hacks 2026.',
    links: {
      github: 'https://github.com/RishvinReddy'
    },
    biography: [],
    education: [],
    domains: [],
    skillGroups: [],
    projects: [],
    experience: [],
    achievements: []
  },
  {
    slug: 'navari-yashwanth-reddy',
    name: 'Navari Yashwanth Reddy',
    handle: '@YashwanthNavari',
    initials: 'NY',
    image: '/team/navari-yashwanth-reddy.png',
    shortIntroduction: 'Build Bros contributor on Releascope for Winter Hacks 2026.',
    links: {
      github: 'https://github.com/YashwanthNavari'
    },
    biography: [],
    education: [],
    domains: [],
    skillGroups: [],
    projects: [],
    experience: [],
    achievements: []
  },
  {
    slug: 'pocharam-gayathri',
    name: 'Pocharam Gayathri',
    handle: '',
    initials: 'PG',
    image: '/team/pocharam-gayathri.png',
    shortIntroduction: 'Build Bros contributor on Releascope for Winter Hacks 2026.',
    links: {},
    biography: [],
    education: [],
    domains: [],
    skillGroups: [],
    projects: [],
    experience: [],
    achievements: []
  },
  {
    slug: 'guggilla-yogamruth-reddy',
    name: 'Guggilla Yogamruth Reddy',
    handle: '',
    initials: 'GY',
    image: '/team/guggilla-yogamruth-reddy.png',
    shortIntroduction: 'Build Bros contributor on Releascope for Winter Hacks 2026.',
    links: {},
    biography: [],
    education: [],
    domains: [],
    skillGroups: [],
    projects: [],
    experience: [],
    achievements: []
  }
];

export function getTeamMemberBySlug(slug: string): TeamMember | undefined {
  return TEAM_MEMBERS.find((member) => member.slug === slug);
}
