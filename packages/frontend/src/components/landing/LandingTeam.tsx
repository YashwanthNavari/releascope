import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { TEAM_MEMBERS } from '../../data/teamMembers';
import { useRouter } from '../../router/Router';

export const LandingTeam: React.FC = () => {
  const { navigate } = useRouter();

  const handleMemberClick = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    e.preventDefault();
    navigate(`/team/${slug}`);
  };

  return (
    <section id="team" className="lp-section lp-section-white" aria-label="Product Team">
      <div className="lp-container">
        <div className="lp-section-header">
          <div className="lp-eyebrow">THE PEOPLE BEHIND THE PRODUCT</div>
          <h2 className="lp-section-title">Built together. Shipped together.</h2>
          <p className="lp-section-subtitle">
            Four builders collaborating to develop Releascope — Software Delivery Intelligence &amp; Release Assurance.
          </p>
        </div>

        {TEAM_MEMBERS.length === 0 ? (
          <div className="lp-consequence-box" style={{ textAlign: 'center', margin: '0 auto 24px', maxWidth: 640 }}>
            Team member profiles have not been published yet.
          </div>
        ) : (
          <div className="lp-team-grid">
            {TEAM_MEMBERS.map((member, idx) => (
              <motion.a
                key={member.slug}
                href={`/team/${member.slug}`}
                className="lp-team-card lp-team-card-link"
                onClick={(e) => handleMemberClick(e, member.slug)}
                aria-label={`View profile for ${member.name}`}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.28, delay: idx * 0.06, ease: 'easeOut' }}
              >
                {member.image ? (
                  <img
                    src={member.image}
                    alt={member.name}
                    className="lp-team-avatar-img"
                    loading="lazy"
                  />
                ) : (
                  <div className="lp-team-avatar" aria-hidden="true">
                    {member.initials}
                  </div>
                )}
                <h3 className="lp-team-name">{member.name}</h3>
                {member.handle && <p className="lp-team-handle">{member.handle}</p>}
                <p className="lp-team-domain">{member.shortIntroduction}</p>
                <span className="lp-team-view-cta">
                  <span>View profile</span>
                  <ArrowRight size={12} aria-hidden="true" />
                </span>
              </motion.a>
            ))}
          </div>
        )}

        <div className="lp-team-meta" aria-label="Team Metadata">
          <span>WINTER HACKS 2026</span>
          <span aria-hidden="true">·</span>
          <span>BUILD BROS</span>
          <span aria-hidden="true">·</span>
          <span>TEAM CODE: CBFR26</span>
        </div>
      </div>
    </section>
  );
};
