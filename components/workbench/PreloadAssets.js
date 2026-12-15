// Loads and counts entry-critical room assets and textures for readiness.
// The city deliberately streams after entry so the monitor and interactive room arrive first.
import { Component, Suspense, useCallback, useEffect, useState } from 'react';
import { useLoader } from '@react-three/fiber';
import { TextureLoader } from 'three';
import { RoomGLTFLoader } from './gltfLoader';

const models = ['/models/monitor.glb', '/models/desk-lamp.glb', '/models/keyboard/optimized.gltf', '/models/chair/optimized.gltf', '/models/radio/optimized.gltf', '/models/plane/optimized.gltf', '/models/plant/optimized.gltf', '/models/firefly/optimized.gltf', '/models/stool/optimized.gltf', '/models/pascal/optimized.gltf', '/models/upliance/interactive.glb', '/models/ceiling-light/optimized.gltf', '/models/paper-ball/scene.gltf', '/models/basketball-hoop/scene.gltf'];
const textures = ['/images/upliance-display.svg', '/images/workbench-about-pixel.svg', '/images/workbench-wallpaper.svg'];
const visualAssets = [...models, ...textures];
export const ASSET_COUNT = visualAssets.length;

function Asset({ url, texture, onLoaded }) {
  // Use the same loader/cache keys as the room, including parsed models and textures.
  useLoader(texture ? TextureLoader : RoomGLTFLoader, url);
  useEffect(() => { onLoaded(url); }, [url, onLoaded]);
  return null;
}
class LoadBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}
export default function PreloadAssets({ onLoaded, onError, onVisualError, onVisualReady, onReady }) {
  const [completed,setCompleted]=useState([]);
  const reportLoaded=useCallback(url=>{
    setCompleted(current=>current.includes(url)?current:[...current,url]);
    onLoaded?.(url);
  },[onLoaded]);
  useEffect(()=>{if(completed.length===ASSET_COUNT){onVisualReady?.();onReady?.();}},[completed.length,onVisualReady,onReady]);
  useEffect(()=>{
    if(completed.length<ASSET_COUNT)return;
    let cancelled=false;
    const warm=()=>{
      if(cancelled)return;
      void import('./History').catch(()=>{});
      void import('./TaskManager').catch(()=>{});
      void import('./Terminal').catch(()=>{});
      void import('./GitHubSnapshot').catch(()=>{});
      void import('./LeetCodeSnapshot').catch(()=>{});
      void import('./AssetCredits').catch(()=>{});
      void import('../AboutChat').catch(()=>{});
    };
    const id=typeof window!=='undefined'&&'requestIdleCallback' in window
      ?window.requestIdleCallback(warm,{timeout:2500})
      :window.setTimeout(warm,900);
    return ()=>{
      cancelled=true;
      if(typeof window!=='undefined'&&'cancelIdleCallback' in window&&'requestIdleCallback' in window){
        window.cancelIdleCallback(id);
      }else{
        window.clearTimeout(id);
      }
    };
  },[completed.length]);
  return <LoadBoundary onError={onVisualError||onError}>
    {models.map(url => <Suspense key={url} fallback={null}><Asset url={url} onLoaded={reportLoaded}/></Suspense>)}
    {textures.map(url=><Suspense key={url} fallback={null}><Asset url={url} texture onLoaded={reportLoaded}/></Suspense>)}
  </LoadBoundary>;
}
