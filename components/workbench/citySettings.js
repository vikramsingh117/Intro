// Centralizes the approved per-year city transform, camera framing, lighting, fog, and material tuning.
// The temporary editor resets to these values and copies the same shape used by the production room.
export const DEFAULT_STREETLIGHT={
  x:4.92,z:2.9,y:0,rotation:90,tilt:0,
  height:.45,poleScale:1,
  light:2.4,distance:4,glow:1,fogGlow:1,coneSpread:1,
};

export const DEFAULT_TRACK={
  trackSegments:6,
  x:7.9,y:.65,z:1.3,rotation:-40,bend:-132,
  scale:.155,trackHeight:1,
  speed:6,offset:1,emissive:.8,
  light:3,lightDistance:5,headlight:1.2,
  color:'#781717',trackColor:'#717f8e',glowColor:'#aea8ff',
};

export const CITY_SETTINGS_BY_YEAR = {
  '2021': {
    x:-8,y:2.5,z:-13.7,scale:.85,heightScale:1,rotation:-58,tilt:0,
    // Continue through the window instead of hiding its frame during the camera move.
    cameraX:-3.85,cameraY:1.73,cameraZ:-3.7,
    targetX:-8,targetY:5.1,targetZ:-14,fov:29,
    exposure:.75,ambient:1.15,warm:69,cool:62,
    fogHeight:1.4,fogThickness:2.4,fogSpread:73,fogDensity:.65,
    shadows:.35,glow:.35,emissive:.5,
  },
  '2025': {
    x:-10.5,y:4,z:-12.6,scale:.95,heightScale:.95,rotation:-25,tilt:-.5,
    cameraX:-3.85,cameraY:2.63,cameraZ:-3.7,
    targetX:-8.1,targetY:4.7,targetZ:-14,fov:45,
    exposure:.8,ambient:1.4,warm:71,cool:62,
    fogHeight:1.8,fogThickness:2.2,fogSpread:72,fogDensity:.65,
    shadows:.3,glow:.8,emissive:3.1,
  },
  '2026': {
    x:-9.7,y:2.2,z:-13.7,scale:.85,heightScale:1,rotation:64,tilt:0,
    cameraX:-2.5,cameraY:3.5,cameraZ:-3.7,
    targetX:-8.1,targetY:3.6,targetZ:-14,fov:45,
    exposure:.8,ambient:1.4,warm:71,cool:62,
    fogHeight:2.4,fogThickness:2.4,fogSpread:73,fogDensity:.65,
    shadows:.3,glow:.7,emissive:1.2,
    streetlights:[
      {x:11.15,z:1.5,y:1.45,rotation:-90,tilt:22,height:.2,poleScale:1.2,light:12,distance:7.5,glow:.65,fogGlow:.75,coneSpread:1.3},
      {x:4,z:5.05,y:1.55,rotation:90,tilt:22,height:.6,poleScale:1.2,light:12,distance:7.5,glow:.9,fogGlow:1,coneSpread:1.2},
    ],
    tracks:[
      {
        trackSegments:5,x:10.9,y:.55,z:1.5,rotation:-40,bend:0,
        scale:.155,trackHeight:1,speed:11,offset:-.5,emissive:.325,
        light:1.6,lightDistance:8.5,headlight:.2375,
        color:'#3b9174',trackColor:'#195845',glowColor:'#ce913b',
      },
      {
        trackSegments:6,x:7.9,y:.65,z:1.3,rotation:-40,bend:-132,
        scale:.155,trackHeight:1,speed:10.5,offset:1,emissive:.725,
        light:2.6,lightDistance:4.75,headlight:.3,
        color:'#781717',trackColor:'#717f8e',glowColor:'#aea8ff',
      },
    ],
  },
};

export const DEFAULT_CITY_SETTINGS=CITY_SETTINGS_BY_YEAR['2026'];
