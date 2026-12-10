// Supplies a shared GLTFLoader configured with Three.js's built-in MeshoptDecoder.
// Room components and PreloadAssets share this class so R3F's useLoader cache keys stay identical.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export class RoomGLTFLoader extends GLTFLoader {
  constructor(manager) {
    super(manager);
    this.setMeshoptDecoder(MeshoptDecoder);
  }
}
