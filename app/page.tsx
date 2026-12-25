import Link from "next/link";

const featureCards = [
  { kind: "writing", title: "An agent that writes and draws on your page", copy: "Ask in plain words. The agent plans a layout, then sketches notes, diagrams, and stickies.", tone: "paper" },
  { kind: "research", title: "Research with a cloud browser", copy: "Search, read, and synthesize real sources, then bring the findings into your notebook.", tone: "lime" },
  { kind: "voice", title: "Talk, and it takes notes", copy: "Turn a voice note into tidy handwriting, diagrams, and useful bullet points.", tone: "dark" },
  { kind: "tools", title: "Everything a page needs", copy: "Pen and highlighter, shapes, tables, sticky notes, and more, all ready on the canvas.", tone: "paper" },
  { kind: "backend", title: "Bring your own backend", copy: "Connect your CloudHike project and keep your notebooks on your own database.", tone: "lime" },
];

export default function Home() {
  return (
    <main className="landing-page lp-page">
      <header className="lp-header">
        <Link href="/" className="lp-brand" aria-label="SYNAPSE AI home"><span className="lp-brand-mark">✎</span><span>SYNAPSE AI</span></Link>
        <nav className="lp-nav" aria-label="Main navigation">
          <a href="#how-it-works">How it works</a><a href="#features">Features</a><a href="#canvas">Canvas</a><a href="#tasks">YouTube</a>
        </nav>
        <div className="lp-header-actions"><Link className="lp-button lp-button-dark lp-button-small" href="/dashboard">Open dashboard <span aria-hidden>→</span></Link><Link className="lp-button lp-button-outline lp-button-small" href="/sign-in">Sign in</Link></div>
      </header>

      <section className="lp-hero" aria-labelledby="hero-title">
        <div className="lp-hero-copy">
          <span className="lp-eyebrow">✦ &nbsp; AI-POWERED DIGITAL CANVAS</span>
          <h1 id="hero-title">The notebook that takes notes for you.</h1>
          <p>SYNAPSE AI pairs a beautiful handwritten canvas with an assistant that sketches study notes, researches the web, and keeps your pages up to date.</p>
          <Link className="lp-button lp-button-dark lp-hero-cta" href="/dashboard">Open your notebooks <span aria-hidden>→</span></Link>
          <div className="lp-social-proof"><span className="lp-avatar-stack" aria-hidden><i>✦</i><i>✎</i><i>●</i></span><span>Made for curious minds</span><span className="lp-stars" aria-label="Five stars">★★★★★</span></div>
        </div>
        <div className="lp-hero-art">
          <img className="lp-hero-illustration" src="/landing/hero-art.png" alt="Illustration of an open notebook, pencil, and friendly AI robot" />
          <span className="lp-art-spark lp-art-spark-one" aria-hidden>✦</span><span className="lp-art-spark lp-art-spark-two" aria-hidden>✳</span>
        </div>
      </section>

      <section className="lp-section lp-how" id="how-it-works">
        <div className="lp-section-heading"><span className="lp-section-label">HOW IT WORKS</span><h2>From blank page to finished notes in a minute</h2><p>No setup and no prompts to learn. Open a notebook and go.</p></div>
        <div className="lp-steps">
          <article className="lp-step-card lp-step-white"><span className="lp-step-number">01</span><h3>Pick a page</h3><p>Choose lined paper, Cornell notes, planners, mind maps, or a blank sheet.</p><div className="lp-template-art" aria-hidden><div className="lp-template-window"><span></span><span></span><span></span><div className="lp-template-grid"><i></i><i></i><i></i><i></i><i></i><i></i></div></div><div className="lp-template-checks"><i></i><i></i><i></i></div><b>✎</b></div></article>
          <article className="lp-step-card lp-step-lime"><span className="lp-step-number lp-step-number-dark">02</span><h3>Write, draw, or just ask</h3><p>Use the pen, type, speak, or tell the agent what you need. It fills the page with editable notes and sketches.</p><div className="lp-step-agent-art" aria-hidden><span className="lp-hand">✍</span><span className="lp-mini-bot">●</span><i className="lp-scribble">〰</i></div></article>
          <article className="lp-step-card lp-step-dark"><span className="lp-step-number">03</span><h3>Save and share your notes</h3><p>Keep your notebook pages together and export the notes you want to revisit.</p><div className="lp-export-art" aria-hidden><span className="lp-file-card">PDF</span><span className="lp-file-card lp-file-image">▧</span><span className="lp-paper-plane">➤</span><span className="lp-clock-art">✦</span></div></article>
        </div>
      </section>

      <section className="lp-section lp-features" id="features">
        <div className="lp-section-heading"><span className="lp-section-label">FEATURES</span><h2>Pen and paper, with a brilliant assistant</h2><p>Everything you love about a paper notebook, plus an agent that writes, draws, searches, and plans alongside you.</p></div>
        <div className="lp-feature-grid">
          {featureCards.map((feature) => <article className={`lp-feature-card lp-tone-${feature.tone}`} key={feature.kind}>
            <div className="lp-feature-copy"><h3>{feature.title}</h3><p>{feature.copy}</p></div>
            <div className={`lp-feature-art lp-art-${feature.kind}`} aria-hidden>
              {feature.kind === "writing" && <><div className="lp-mini-flow-title">The Water Cycle</div><div className="lp-water-flow"><span>☀</span><i>→</i><span>☁</span><i>↓</i><span>≈</span></div><div className="lp-water-labels">Evaporation&nbsp; · &nbsp;Rain&nbsp; · &nbsp;Collection</div></>}
              {feature.kind === "research" && <div className="lp-browser-card"><div className="lp-browser-dots"><i></i><i></i><i></i></div><div className="lp-search-line">⌕ &nbsp; Search sources</div><span>✓ &nbsp; Search studies</span><span>✓ &nbsp; Read top sources</span><span>✓ &nbsp; Write findings</span></div>}
              {feature.kind === "voice" && <><div className="lp-waveform">{Array.from({ length: 19 }, (_, index) => <i key={index} style={{ height: `${18 + ((index * 17) % 44)}px` }} />)}</div><span className="lp-mic">●</span><span className="lp-voice-note">“Explain the cell structure”</span></>}
              {feature.kind === "tools" && <div className="lp-tool-board"><span>✎ Ink &amp; pen</span><span>▧ Sticky notes</span><span>▦ Shapes &amp; tables</span><span>&lt;/&gt; Code blocks</span></div>}
              {feature.kind === "backend" && <><div className="lp-database"><i></i><i></i><i></i></div><span className="lp-plug">⌁</span><span className="lp-connected">✓ Connected</span></>}
            </div>
          </article>)}
        </div>
      </section>

      <section className="lp-section lp-canvas-section" id="canvas">
        <div className="lp-section-heading"><span className="lp-section-label">CANVAS</span><h2>A live playground where ideas draw themselves</h2><p>Watch your agent collaborate on notebook pages. Every note and diagram stays editable.</p></div>
        <div className="lp-canvas-preview" aria-label="Illustrated preview of a notebook canvas and agent">
          <div className="lp-canvas-topbar"><span className="lp-window-dots"><i></i><i></i><i></i></span><strong>Biology · Photosynthesis — Page 3 of 8</strong><span className="lp-saved">Saved ✓</span></div>
          <div className="lp-canvas-body">
            <aside className="lp-page-list"><span>Pages</span><div className="lp-page-thumb">Introduction<i></i><i></i><i></i></div><div className="lp-page-thumb">Plant anatomy<i></i><i></i><i></i></div><div className="lp-page-thumb lp-page-selected">Photosynthesis<i></i><i></i><i></i></div><div className="lp-page-thumb">Summary<i></i><i></i><i></i></div></aside>
            <div className="lp-paper"><h3>Photosynthesis</h3><div className="lp-photosynthesis"><span className="lp-sun">☀</span><span className="lp-light-label">Light energy</span><span className="lp-leaf">🍃</span><span className="lp-chem">6CO₂ + 6H₂O + light</span><span className="lp-chloro">Chloroplast</span><span className="lp-glucose">Glucose + O₂</span><span className="lp-recap"><b>Recap</b><br />Light + water + CO₂<br />→ sugar + oxygen</span></div><ul><li>Happens inside the chloroplasts</li><li>Needs water, carbon dioxide, and light</li><li>Releases oxygen into the air</li></ul></div>
            <aside className="lp-agent-panel"><div className="lp-agent-heading"><span>✦</span><div><b>Notebook Agent</b><small>● Online</small></div><span>×</span></div><div className="lp-agent-prompt">Turn chapter 4 into an illustrated study page</div><div className="lp-agent-progress"><span>✓ &nbsp; Read the page and template</span><span>✓ &nbsp; Planned a 3-part layout</span><span>✓ &nbsp; Drew the flow diagram</span><span>✓ &nbsp; Added recap notes</span></div><div className="lp-agent-done">Done! Every stroke, label, and sticky is a real element you can edit.</div></aside>
          </div>
        </div>
      </section>

      <section className="lp-section lp-tasks" id="tasks">
        <div className="lp-section-heading"><span className="lp-section-label">YOUTUBE SUMMARIZER</span><h2>Turn a video into notes you can use</h2><p>Paste a public YouTube link to get concise takeaways, chapters, and a recap sticky for your notebook.</p></div>
        <div className="lp-task-grid"><article className="lp-task-card"><div><h3>Paste a video link</h3><p>Use public captions from an educational video, lecture, or tutorial.</p><span>✓ &nbsp; No YouTube API key required</span></div><div className="lp-task-drawing" aria-hidden><span>▶</span><b>▤</b><i>✎</i></div></article><article className="lp-task-card lp-task-highlight"><div><h3>Get structured study notes</h3><p>Gemini creates key takeaways, timestamped chapters, and a short recap.</p><span>✓ &nbsp; Save directly to a new notebook</span></div><div className="lp-task-drawing" aria-hidden><span>02:15</span><b>☷</b><i>✦</i></div></article></div>
        <div className="lp-testimonial"><div className="lp-person"><span>SC</span><b>Sarah Chen<small>Research Lead</small></b></div><blockquote>“I can turn a lesson video into skimmable notes and a recap, then keep everything together in my notebook.”</blockquote><div className="lp-testimonial-stars">★★★★★</div></div>
      </section>

      <section className="lp-closing"><div><h2>Let’s make things happen.</h2><p>Get started with a notebook and let your ideas take shape.</p></div><div className="lp-closing-art" aria-hidden><span>✎</span><b>◉</b><i>✦</i></div><Link className="lp-button lp-button-lime" href="/dashboard">Open your notebooks <span aria-hidden>→</span></Link></section>
      <footer className="lp-footer"><Link href="/" className="lp-brand"><span className="lp-brand-mark">✎</span><span>SYNAPSE AI</span></Link><span>© 2026 SYNAPSE AI</span></footer>
    </main>
  );
}
