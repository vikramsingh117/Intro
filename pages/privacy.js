// Explains the portfolio's visit analytics, public submissions, assistant logging, notifications, and retention behavior.
// It provides a direct contact path for questions or deletion requests without loading interactive site features.
import Head from 'next/head';
import Link from 'next/link';

export default function Privacy(){
  return <main style={{maxWidth:720,margin:'0 auto',padding:'48px 24px',lineHeight:1.8}}>
    <Head><title>Privacy - Vikram Singh</title></Head>
    <Link href="/"><a>← Home</a></Link>
    <h1>Privacy</h1>
    <p>This portfolio records your IP address, approximate country/state, visits, estimated visit duration and visible-tab time, pages viewed, and interactions with controls on Simple and After Hours. This helps me understand how the portfolio is used.</p>
    <p>These records are stored in my MongoDB database. An IP address can be shared by several people or change over time; location estimates can be inaccurate. For visits identified as being from India, I receive an ntfy notification naming the state when available. Your IP and interaction history are not included in that notification.</p>
    <p>Interaction analytics record app actions along with text you type or submit inside portfolio apps—such as AI assistant prompts and drafts, simulated terminal commands and drafts, and sticky-note text or drafts—while never recording admin sign-in (<code>sudo</code>) credentials or uploaded/captured photo contents. Photos and wall notes that you explicitly share are public and stored separately. New photo uploads send me a notification linking to the photo. Publishing a sticky note sends its message to my ntfy notification topic. Camera access starts only when you request it.</p>
    <p>The Task Manager System Information tab reads browser-provided diagnostics on demand, such as display, storage estimates, network hints, page performance, and graphics limits. This report stays in the open app, is not persisted, and is not sent to analytics. Copying the report writes it to your clipboard only after you select Copy report. If you ask the portfolio assistant what it knows about you, that request reads the same on-demand browser diagnostics along with your IP, approximate edge location, and recorded visit count to answer your question.</p>
    <p>When you use the assistant, your question and its response are stored separately in MongoDB, including timestamps, whether the response used AI or résumé fallback, completion status, model name, token counts, finish reason, and server duration when available. Completed replies send me an ntfy notification containing your question and response mode. Avoid including sensitive information in questions. Chat records currently have no automatic deletion schedule.</p>
    <p>Visit records currently have no automatic deletion schedule. For questions or a deletion request, contact <a href="mailto:vikramandanshu@gmail.com">vikramandanshu@gmail.com</a>. Avoid sending additional personal information until we establish what is needed to locate a record.</p>
  </main>;
}
