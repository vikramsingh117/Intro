// Server-only: the unguessable topic must never be exposed in browser bundles or API responses.
async function sendNotification(payload) {
  const topic = process.env.NTFY_PHOTO_TOPIC;
  if (!topic) return;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch('https://ntfy.sh/', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({topic,...payload}),
    });
    if (!response.ok) console.warn('Portfolio alert delivery failed:', response.status);
    await response.body?.cancel();
  } catch {
    // Notification outages must not turn a successfully saved photo into a failed upload.
    console.warn('Portfolio alert delivery unavailable.');
  } finally {
    clearTimeout(timeout);
  }
}

export const notifyPhotoUpload=id=>sendNotification({
  title:'After Hours: new photo',message:'Someone uploaded a photo to your portfolio. Tap to view it.',tags:['camera'],
  click:`https://vikram-singh.vercel.app/api/photos?id=${encodeURIComponent(id)}`,
});
function formatDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

function formatTimeline(events = []) {
  const ordered = [...events].sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const lines = ordered.map(event => {
    const time = String(event.atIST || '').slice(11, 19) || String(event.at || '').slice(11, 19);
    const target = event.target ? `: ${event.target}` : '';
    return `${time ? `${time} · ` : ''}${event.action}${target} (${event.path})`;
  });
  const maxChars = 3000;
  let kept = [];
  let length = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (kept.length > 0 && length + line.length + 1 > maxChars) break;
    kept.unshift(line);
    length += line.length + 1;
  }
  const omitted = lines.length - kept.length;
  if (omitted > 0) kept.unshift(`... (${omitted} earlier event${omitted === 1 ? '' : 's'})`);
  return kept.join('\n');
}

export const notifyIndiaVisit=({ visitId, state, landingPath = '/', durationSeconds = 0, activeSeconds = 0, events = [], isInitial = true })=>{
  const header = [
    state ? `Visitor from ${state} · ${landingPath}` : `Visitor from India (state unavailable) · ${landingPath}`,
    `Total: ${formatDuration(durationSeconds)} · Active: ${formatDuration(activeSeconds)} · ${events.length} event${events.length === 1 ? '' : 's'}`,
  ].join('\n');
  const timeline = formatTimeline(events);
  return sendNotification({
    ...(visitId ? { sequence_id: visitId } : {}),
    priority: isInitial ? 3 : 2,
    title: state ? `Portfolio visitor · ${state}` : 'Portfolio visitor',
    message: timeline ? `${header}\n\n${timeline}` : header,
    tags: ['india'],
  });
};

export const notifyStickyNote=text=>sendNotification({
  title:'After Hours: new sticky note',message:text,tags:['memo'],
  click:'https://vikram-singh.vercel.app/after-hours',
});

export const notifyChatResponse=({prompt,mode,createdAtIST})=>sendNotification({
  title:'Portfolio: chatbot response',
  message:`${mode==='ai'?'AI response generated':'Résumé fallback response'}\n${createdAtIST}\nQuestion: ${prompt}`,
  tags:['speech_balloon'],
});
