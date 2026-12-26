// Holds pure mascot transition, working-state cycling, and measured text-pagination helpers used by DesktopMascot.
// Keeping layout math outside React makes speech paging deterministic across desktop and mobile sizes.
export const COMMAND_WINDOWS = new Set(['Terminal', 'Task Manager', 'GitHub', 'LeetCode', 'Behind the Scenes']);
export const GYM_WINDOWS = new Set(['My Work', 'Projects', 'Credits']);
export const WORKING_STATES = ['running-commands-fluid', 'using-tool', 'using-tool-fluid'];

export function initialWorkingIndex(activeWindow) {
  if (COMMAND_WINDOWS.has(activeWindow)) return 0;
  if (GYM_WINDOWS.has(activeWindow)) return 1;
  return 2;
}

export function nextWorkingIndex(currentIndex, completedState) {
  if (WORKING_STATES[currentIndex] !== completedState) return currentIndex;
  return (currentIndex + 1) % WORKING_STATES.length;
}

export function mascotTransition(previous, next, animate=true) {
  if(previous===next||!animate)return null;
  return next?'tucking':'waking';
}

// Word-wrap to a measured pixel-font width, then paginate to the reserved band.
export function paginateHint(text, measure, width, maxLines) {
  const lines=[];let line='';
  for(const word of text.trim().split(/\s+/)) {
    const candidate=line?`${line} ${word}`:word;
    if(line&&measure(candidate)>width){lines.push(line);line=word;}
    else line=candidate;
  }
  if(line)lines.push(line);
  const pages=[],count=Math.max(1,Math.floor(maxLines));
  for(let i=0;i<lines.length;i+=count)pages.push(lines.slice(i,i+count).join(' '));
  return pages.length?pages:[''];
}
