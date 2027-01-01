/**
 * CSS shared by the marketing pages (landing, /agent).
 *
 * These rules were copied between page.tsx and agent/page.tsx, so a restyled
 * button only landed on one page. Render this once per page instead.
 * Page-specific rules stay in their own page's <style> block.
 */
export function MarketingStyles() {
  return (
    <style>{`
      .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }
      .section-label {
        font-size: 12px; letter-spacing: .16em; color: #5b63d3; font-weight: 600;
        font-family: 'JetBrains Mono', ui-monospace, monospace;
      }

      .ph-btn-primary {
        display: inline-flex; align-items: center; gap: 8px;
        background: #5b63d3; color: #fff; font-size: 15px; font-weight: 600;
        padding: 13px 24px; border-radius: 11px; text-decoration: none;
        box-shadow: 0 8px 30px -8px rgba(91,99,211,.75); transition: filter .15s;
      }
      .ph-btn-primary:hover { filter: brightness(1.12); }

      .ph-btn-secondary {
        display: inline-flex; align-items: center; gap: 8px;
        background: #111111; color: #ededed; font-size: 15px; font-weight: 600;
        padding: 13px 24px; border: 1px solid #2a2a2a; border-radius: 11px; text-decoration: none;
        transition: border-color .15s, background .15s;
      }
      .ph-btn-secondary:hover { border-color: #3a3a3a; background: #151515; }

      /* Gradient border: padding-box fill over a border-box gradient. */
      .ph-glow-panel {
        position: relative; border-radius: 28px; padding: 56px;
        background:
          linear-gradient(#0e0e14, #0e0e14) padding-box,
          linear-gradient(135deg, #5b63d3, #8b5cf6 45%, #2a2a3a 100%) border-box;
        border: 1px solid transparent;
      }
      @media (max-width: 900px) { .ph-glow-panel { padding: 36px 24px; border-radius: 22px; } }
    `}</style>
  );
}
