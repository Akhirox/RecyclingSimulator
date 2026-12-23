import * as THREE from 'three';

const _box = new THREE.Box3(), _size = new THREE.Vector3(), _center = new THREE.Vector3();

let studio: { r: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;

/** A small picture of a model, on a transparent background. `far`: distance, in sizes of the model. */
export function renderPicture(o: THREE.Object3D, w = 160, h = 160, far = 2.6): string {
  if (!studio) {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xfff1d8, 3.2);
    key.position.set(2, 3, 3);
    const rim = new THREE.DirectionalLight(0x9fc6ff, 2);
    rim.position.set(-3, 2, -2);
    scene.add(key, rim, new THREE.HemisphereLight(0xdfe9f5, 0x6a5a48, 1.8));
    studio = { r, scene, cam: new THREE.PerspectiveCamera(30, 1, 0.05, 60) };
  }
  const { r, scene, cam } = studio;
  r.setSize(w, h, false);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  o.updateMatrixWorld(true);
  _box.setFromObject(o);
  _box.getSize(_size);
  _box.getCenter(_center);
  const d = Math.max(_size.x, _size.y, _size.z) * far;
  cam.position.set(_center.x + d * 0.45, _center.y + d * 0.3, _center.z + d * 0.85);
  cam.lookAt(_center);
  scene.add(o);
  r.render(scene, cam);
  scene.remove(o);
  return r.domElement.toDataURL();
}
