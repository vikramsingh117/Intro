// Renders an inline stepped-keyframe SVG state from Harriszed/mascot-studio
// or our custom mascotStudioArt animations (e.g. 'walk').
// Uses viewBox="43 70 107 86" with overflow:visible so the 85x86 character body
// matches DesktopMascot's exact scale and ground baseline.
import githubStates from '../../lib/mascotGithubStates.json';
import { getMascotAnimation } from '../../lib/mascotStudioArt';

export default function GitHubMascotSprite({
  state = 'idle-fluid',
  paused = false,
  flipX = false,
  loop = true,
  onAnimationEnd,
  className = '',
  style,
}) {
  const animation = githubStates[state] || getMascotAnimation(state) || githubStates['idle-fluid'];
  const mergedStyle = {
    '--cm-color': '#DD775B',
    '--cm-ink': '#000000',
    '--cm-tempo': 1,
    '--cm-repeat': loop ? 'infinite' : '1',
    transform: flipX ? 'scaleX(-1)' : undefined,
    ...style,
  };

  return (
    <svg
      key={animation.name}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="43 70 107 86"
      aria-hidden="true"
      shapeRendering="crispEdges"
      className={`cm-root ${className}`}
      data-state={animation.name}
      data-paused={paused ? 'true' : undefined}
      style={mergedStyle}
      onAnimationEnd={onAnimationEnd ? event => {
        if (!event.animationName || event.animationName.startsWith(`cm-${animation.name}-`)) {
          onAnimationEnd(animation.name);
        }
      } : undefined}
    >
      <style>{animation.css}</style>
      <g dangerouslySetInnerHTML={{ __html: animation.markup }} />
    </svg>
  );
}
