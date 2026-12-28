// Shared Work / Build tile metadata and pixel marks keep the 2D room and 3D projection visually identical.
import { LEETCODE_SNAPSHOT } from '../../lib/leetcodeData.mjs';

export const WORK_BOARD_TILES = [
  { id:'github', title:'GITHUB', detail:'OPEN SOURCE', summary:'REPOSITORIES  /  SELECTED CONTRIBUTIONS', color:'#d9d7c6', ink:'#20302a', worldOffset:[-1.246,.5], iconGrid:24, icon:[
    // Octocat silhouette: pointed ears, broad head, tapered body, feet, and curling tail.
    [5,2,4,1],[18,2,3,1],[4,3,6,1],[16,3,6,1],[4,4,8,1],[14,4,8,1],
    [3,5,19,2],[4,7,18,4],[5,11,16,2],[6,13,14,2],[8,15,10,2],
    [9,17,4,4],[15,16,3,5],[8,21,6,2],[14,21,6,2],
    [3,14,4,1],[2,13,3,1],[1,14,3,2],[2,16,3,1],[3,17,3,1],[4,18,5,2],[6,20,4,1],
  ]},
  { id:'leetcode', title:'LEETCODE', detail:`${LEETCODE_SNAPSHOT.solved} SOLVED`, summary:'ALGORITHMS  /  SAVED PROFILE SNAPSHOT', color:'#e4dfd4', ink:'#242923', worldOffset:[1.138,.5], iconGrid:24, icon:[
    // LeetCode's open angular loop with its distinct horizontal gray terminal.
    [9,2,5,2,'#f5a623'],[7,3,4,2,'#f5a623'],[5,5,4,2,'#f5a623'],[3,7,4,3,'#f5a623'],
    [2,10,4,4,'#f5a623'],[3,14,4,3,'#f5a623'],[5,17,4,2,'#f5a623'],[7,19,5,2,'#f5a623'],
    [11,20,4,2,'#f5a623'],[14,18,3,2,'#f5a623'],[16,16,3,2,'#f5a623'],[18,14,3,2,'#f5a623'],
    [7,6,2,2,'#242923'],[5,8,2,5,'#242923'],[6,13,2,3,'#242923'],[8,15,3,2,'#242923'],
    [10,10,12,3,'#a8aaad'],[11,9,10,1,'#c4c5c7'],
  ]},
  { id:'upliance', title:'UPLIANCE', detail:'AI PRODUCT ENG', summary:'UPLIANCE.AI  /  JAN 2026 – PRESENT', color:'#a6b494', ink:'#213127', worldOffset:[-1.246,-.464], icon:[
    [4,1,8,2],[3,3,10,2],[3,5,6,6],[9,5,4,6,'#172e32'],[4,11,8,3],[2,14,12,1],
  ]},
  { id:'office', title:'OFFICE SOLUTIONS', detail:'BACKEND TRAINEE', summary:'POWER BI BENCHMARKING  /  SPRING BOOT', color:'#bb957d', ink:'#30251f', worldOffset:[1.138,-.464], icon:[
    [3,2,10,12],[1,13,14,2],[5,4,2,2],[9,4,2,2],[5,8,2,2],[9,8,2,2],[7,11,2,3],
  ]},
];

export const workBoardTileIndex=id=>WORK_BOARD_TILES.findIndex(tile=>tile.id===(id==='upliance-tile'?'upliance':id));

export function drawWorkBoardIcon(context, tile, x, y, size) {
  if (tile.id === 'github') {
    const cx = x + size / 2;
    const cy = y + size / 2;
    const r = size * 0.47;
    context.save();
    context.beginPath();
    context.arc(cx, cy, r, 0, Math.PI * 2);
    context.fillStyle = '#20302a';
    context.fill();
    context.lineWidth = Math.max(1.5, size * 0.035);
    context.strokeStyle = '#d9d7c6';
    context.stroke();
    context.clip();

    // Classic Octocat mark inside the badge
    context.fillStyle = '#eae6d7';
    context.beginPath();
    // Left ear
    context.moveTo(cx - r * 0.46, cy - r * 0.14);
    context.lineTo(cx - r * 0.44, cy - r * 0.54);
    context.lineTo(cx - r * 0.14, cy - r * 0.36);
    // Top of head
    context.quadraticCurveTo(cx, cy - r * 0.44, cx + r * 0.14, cy - r * 0.36);
    // Right ear
    context.lineTo(cx + r * 0.44, cy - r * 0.54);
    context.lineTo(cx + r * 0.46, cy - r * 0.14);
    // Right cheek & torso
    context.bezierCurveTo(cx + r * 0.56, cy + r * 0.05, cx + r * 0.48, cy + r * 0.32, cx + r * 0.22, cy + r * 0.42);
    context.quadraticCurveTo(cx + r * 0.30, cy + r * 0.54, cx + r * 0.28, cy + r * 0.96);
    context.lineTo(cx - r * 0.26, cy + r * 0.96);
    context.quadraticCurveTo(cx - r * 0.28, cy + r * 0.72, cx - r * 0.26, cy + r * 0.58);
    // Curling tail
    context.bezierCurveTo(cx - r * 0.52, cy + r * 0.64, cx - r * 0.60, cy + r * 0.44, cx - r * 0.72, cy + r * 0.38);
    context.bezierCurveTo(cx - r * 0.58, cy + r * 0.36, cx - r * 0.50, cy + r * 0.48, cx - r * 0.26, cy + r * 0.44);
    context.lineTo(cx - r * 0.22, cy + r * 0.42);
    // Left cheek
    context.bezierCurveTo(cx - r * 0.48, cy + r * 0.32, cx - r * 0.56, cy + r * 0.05, cx - r * 0.46, cy - r * 0.14);
    context.closePath();
    context.fill();
    context.restore();
    return;
  }
  const unit=size/(tile.iconGrid||16);
  tile.icon.forEach(([left,top,width,height,color])=>{
    context.fillStyle=color||tile.ink;
    context.fillRect(
    Math.round(x+left*unit),Math.round(y+top*unit),Math.ceil(width*unit),Math.ceil(height*unit)
    );
  });
}
