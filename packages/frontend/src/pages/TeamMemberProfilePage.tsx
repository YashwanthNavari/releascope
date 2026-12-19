import React, { useEffect } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, GraduationCap, Briefcase, Award, Layers } from 'lucide-react';
import { TEAM_MEMBERS, type TeamMember } from '../data/teamMembers';
import { useRouter } from '../router/Router';
import { LandingNavbar } from '../components/landing/LandingNavbar';
import { LandingFooter } from '../components/landing/LandingFooter';
import '../components/landing/landing.css';

export interface TeamMemberProfilePageProps {
  member: TeamMember;
}

export const TeamMemberProfilePage: React.FC<TeamMemberProfilePageProps> = ({ member }) => {
  const { navigate } = useRouter();

  const currentIndex = TEAM_MEMBERS.findIndex((m) => m.slug === member.slug);
  const hasMultipleMembers = TEAM_MEMBERS.length > 1 && currentIndex >= 0;
  const prevMember = hasMultipleMembers
    ? TEAM_MEMBERS[(currentIndex - 1 + TEAM_MEMBERS.length) % TEAM_MEMBERS.length]
    : null;
  const nextMember = hasMultipleMembers
    ? TEAM_MEMBERS[(currentIndex + 1) % TEAM_MEMBERS.length]
    : null;

  useEffect(() => {
    window.scrollTo(0, 0);
    const prevTitle = document.title;
    const handlePart = member.handle ? ` (${member.handle})` : '';
    document.title = `${member.name}${handlePart} — Build Bros | Releascope`;

    const metaDesc = document.querySelector('meta[name="description"]');
    const prevDesc = metaDesc?.getAttribute('content') || '';
    if (metaDesc) {
      metaDesc.setAttribute('content', `${member.name} — ${member.shortIntroduction}. Build Bros team profile for Releascope.`);
    }

    const ogTitle = document.querySelector('meta[property="og:title"]');
    const prevOgTitle = ogTitle?.getAttribute('content') || '';
    if (ogTitle) {
      ogTitle.setAttribute('content', `${member.name} — Build Bros | Releascope`);
    }

    return () => {
      document.title = prevTitle;
      if (metaDesc && prevDesc) metaDesc.setAttribute('content', prevDesc);
      if (ogTitle && prevOgTitle) ogTitle.setAttribute('content', prevOgTitle);
    };
  }, [member]);

  const navigateToMember = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    e.preventDefault();
    navigate(`/team/${slug}`);
  };

  const navigateToTeamSection = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    navigate('/');
    setTimeout(() => {
      const el = document.getElementById('team');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  return (
    <div className="landing-page-root">
      <LandingNavbar />

      <main id="main-content">
        {/* A. Profile Hero */}
        <section className="lp-profile-hero" aria-label={`${member.name} Profile Introduction`}>
          <div className="lp-container">
            <a href="/#team" className="lp-back-link" onClick={navigateToTeamSection}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Back to Build Bros</span>
            </a>

            <div className="lp-profile-hero-card">
              <div className="lp-profile-hero-top">
                {member.image ? (
                  <img
                    src={member.image}
                    alt={member.name}
                    className="lp-profile-avatar-lg lp-profile-avatar-img"
                  />
                ) : (
                  <div className="lp-profile-avatar-lg" aria-hidden="true">
                    {member.initials}
                  </div>
                )}
                <div className="lp-profile-hero-meta">
                  <div className="lp-eyebrow" style={{ marginBottom: 10 }}>
                    <span>
                      BUILD BROS · TEAM CBFR26{member.handle ? ` · ${member.handle.toUpperCase()}` : ''}
                    </span>
                  </div>
                  <h1 className="lp-profile-name">{member.name}</h1>
                  <p className="lp-profile-intro">{member.shortIntroduction}</p>
                </div>
              </div>

              {(member.links.github || member.links.linkedin || member.links.portfolio || member.links.venture) && (
                <div className="lp-profile-links-bar" aria-label="Professional profile links">
                  {member.links.github && (
                    <a
                      href={member.links.github}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lp-btn-secondary"
                    >
                      <span>GitHub</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                  {member.links.linkedin && (
                    <a
                      href={member.links.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lp-btn-secondary"
                    >
                      <span>LinkedIn</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                  {member.links.portfolio && (
                    <a
                      href={member.links.portfolio}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lp-btn-secondary"
                    >
                      <span>Portfolio</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                  {member.links.venture && (
                    <a
                      href={member.links.venture.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lp-btn-secondary"
                    >
                      <span>{member.links.venture.label}</span>
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* B & C. About & Education */}
        {(member.biography.length > 0 || member.education.length > 0) && (
          <section className="lp-section lp-section-white" aria-label="About and Education">
            <div className="lp-container">
              <div className="lp-profile-two-col">
                {member.biography.length > 0 && (
                  <article className="lp-card">
                    <div className="lp-eyebrow" style={{ marginBottom: 12 }}>01 // ABOUT</div>
                    <h2 className="lp-profile-subheading">Background</h2>
                    <div className="lp-profile-bio">
                      {member.biography.map((paragraph) => (
                        <p key={paragraph} className="lp-type-body" style={{ margin: '0 0 14px' }}>
                          {paragraph}
                        </p>
                      ))}
                    </div>
                  </article>
                )}

                {member.education.length > 0 && (
                  <article className="lp-card">
                    <div className="lp-eyebrow" style={{ marginBottom: 12 }}>02 // EDUCATION</div>
                    <h2 className="lp-profile-subheading">Academic Background</h2>
                    <ul className="lp-spec-list">
                      {member.education.map((edu) => (
                        <li key={edu} className="lp-spec-item" style={{ justifyContent: 'flex-start', gap: 10 }}>
                          <GraduationCap size={16} style={{ color: 'var(--lp-accent)', flexShrink: 0 }} aria-hidden="true" />
                          <span>{edu}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                )}
              </div>
            </div>
          </section>
        )}

        {/* D & E. Technical Domains & Skills */}
        {(member.domains.length > 0 || member.skillGroups.length > 0) && (
          <section className="lp-section lp-section-ivory" aria-label="Technical Expertise">
            <div className="lp-container">
              <div className="lp-profile-two-col">
                {member.domains.length > 0 && (
                  <article className="lp-card">
                    <div className="lp-eyebrow" style={{ marginBottom: 12 }}>03 // TECHNICAL DOMAINS</div>
                    <h2 className="lp-profile-subheading">Areas of Interest</h2>
                    <div className="lp-domain-pills">
                      {member.domains.map((domain) => (
                        <span key={domain} className="lp-badge lp-badge-neutral" style={{ textTransform: 'none', fontSize: 12 }}>
                          {domain}
                        </span>
                      ))}
                    </div>
                  </article>
                )}

                {member.skillGroups.length > 0 && (
                  <article className="lp-card">
                    <div className="lp-eyebrow" style={{ marginBottom: 12 }}>04 // TECHNICAL SKILLS</div>
                    <h2 className="lp-profile-subheading">Technologies &amp; Tools</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {member.skillGroups.map((group) => (
                        <div key={group.category}>
                          <div className="lp-mono" style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--lp-text-muted)', marginBottom: 6 }}>
                            {group.category.toUpperCase()}
                          </div>
                          <div className="lp-domain-pills">
                            {group.items.map((skill) => (
                              <span key={skill} className="lp-badge lp-badge-blue" style={{ textTransform: 'none', fontSize: 12 }}>
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                )}
              </div>
            </div>
          </section>
        )}

        {/* F. Selected Projects */}
        {member.projects.length > 0 && (
          <section className="lp-section lp-section-white" aria-label="Selected Projects">
            <div className="lp-container">
              <div className="lp-section-header" style={{ textAlign: 'left', margin: '0 0 32px' }}>
                <div className="lp-eyebrow">05 // SELECTED PROJECTS</div>
                <h2 className="lp-section-title" style={{ fontSize: 'clamp(1.75rem, 3vw, 2.35rem)' }}>
                  Publicly Documented Projects
                </h2>
              </div>

              <div className="lp-grid-3">
                {member.projects.map((project) => (
                  <article key={project.name} className="lp-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <span className="lp-badge lp-badge-neutral">{project.category}</span>
                    </div>
                    <h3 className="lp-card-title">{project.name}</h3>
                    <p className="lp-card-text" style={{ marginBottom: 14 }}>{project.description}</p>
                    <div className="lp-domain-pills" style={{ marginBottom: project.repoUrl || project.demoUrl ? 14 : 0 }}>
                      {project.technologies.map((tech) => (
                        <span key={tech} className="lp-mono" style={{ fontSize: 11.5, color: 'var(--lp-text-muted)' }}>
                          #{tech}
                        </span>
                      ))}
                    </div>
                    {project.repoUrl && (
                      <a
                        href={project.repoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="lp-btn-secondary"
                        style={{ padding: '7px 12px', fontSize: 12 }}
                      >
                        <span>Repository</span>
                        <ExternalLink size={12} aria-hidden="true" />
                      </a>
                    )}
                  </article>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* G, H & I. Experience, Achievements & Releascope Collaboration */}
        <section className="lp-section lp-section-ivory" aria-label="Experience, Achievements and Releascope Collaboration">
          <div className="lp-container">
            <div className="lp-grid-2">
              {member.experience.length > 0 && (
                <article className="lp-card">
                  <div className="lp-eyebrow" style={{ marginBottom: 12 }}>06 // EXPERIENCE</div>
                  <h2 className="lp-profile-subheading">Documented Experience</h2>
                  {member.experience.map((exp) => (
                    <div key={exp.organization} className="lp-consequence-box" style={{ marginTop: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <Briefcase size={15} style={{ color: 'var(--lp-accent)' }} aria-hidden="true" />
                        <strong>{exp.organization}{exp.role ? ` — ${exp.role}` : ''}</strong>
                      </div>
                      <div>{exp.note}</div>
                    </div>
                  ))}
                </article>
              )}

              {member.achievements.length > 0 && (
                <article className="lp-card">
                  <div className="lp-eyebrow" style={{ marginBottom: 12 }}>07 // ACHIEVEMENTS</div>
                  <h2 className="lp-profile-subheading">Recognition &amp; Patents</h2>
                  {member.achievements.map((ach) => (
                    <div key={ach.title} className="lp-consequence-box" style={{ marginTop: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <Award size={15} style={{ color: 'var(--lp-success)' }} aria-hidden="true" />
                        <strong>{ach.title}</strong>
                      </div>
                      <div>{ach.attribution}</div>
                      <div className="lp-mono" style={{ fontSize: 11, color: 'var(--lp-text-muted)', marginTop: 6 }}>
                        {ach.sourceNote}
                      </div>
                    </div>
                  ))}
                </article>
              )}

              <article className="lp-card" style={{ gridColumn: member.experience.length === 0 && member.achievements.length === 0 ? '1 / -1' : undefined }}>
                <div className="lp-eyebrow" style={{ marginBottom: 12 }}>WORKING ON RELEASCOPE</div>
                <h2 className="lp-profile-subheading" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Layers size={18} style={{ color: 'var(--lp-accent)' }} aria-hidden="true" />
                  <span>Build Bros Collaboration</span>
                </h2>
                <p className="lp-type-body" style={{ margin: '0 0 12px' }}>
                  We are collaborating as Build Bros to develop Releascope, a software delivery intelligence and release assurance platform for engineering teams.
                </p>
                <div className="lp-consequence-box">
                  Part of the four-member Build Bros team developing Releascope for Winter Hacks 2026.
                </div>
                {member.biography.length === 0 &&
                  member.education.length === 0 &&
                  member.projects.length === 0 && (
                    <p className="lp-mono" style={{ fontSize: 12, color: 'var(--lp-text-muted)', margin: '14px 0 0' }}>
                      Additional profile details (bio, education, skills, projects, and external links) are pending verification and have been intentionally left blank.
                    </p>
                  )}
              </article>
            </div>
          </div>
        </section>

        {/* J & K. Member Navigation */}
        <section className="lp-section lp-section-white" aria-label="Team Member Navigation">
          <div className="lp-container">
            <div className="lp-profile-nav-bar">
              {prevMember && (
                <a
                  href={`/team/${prevMember.slug}`}
                  className="lp-btn-secondary"
                  onClick={(e) => navigateToMember(e, prevMember.slug)}
                >
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>Previous: {prevMember.name}</span>
                </a>
              )}

              <a
                href="/#team"
                className="lp-btn-primary"
                onClick={navigateToTeamSection}
              >
                <span>Back to Build Bros</span>
              </a>

              {nextMember && (
                <a
                  href={`/team/${nextMember.slug}`}
                  className="lp-btn-secondary"
                  onClick={(e) => navigateToMember(e, nextMember.slug)}
                >
                  <span>Next: {nextMember.name}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
};
