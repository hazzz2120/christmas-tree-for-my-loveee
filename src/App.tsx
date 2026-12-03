import { useState, useMemo, useRef, useEffect, useCallback, Suspense } from 'react';
import { Canvas, useFrame, extend } from '@react-three/fiber';
import {
  OrbitControls,
  PerspectiveCamera,
  shaderMaterial,
  Float,
  Stars,
  Sparkles
} from '@react-three/drei';
import * as THREE from 'three';
import { MathUtils } from 'three';
import * as random from 'maath/random';
import { GestureRecognizer, FilesetResolver } from "@mediapipe/tasks-vision";

// Ảnh & Video: bỏ file vào src/photos và src/videos rồi push lên GitHub
const photoModules = import.meta.glob('./photos/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const videoModules = import.meta.glob('./videos/*.{mp4,webm,MP4,WEBM}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const videoPaths = Object.keys(videoModules)
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  .map((k) => videoModules[k]);
const bodyPhotoPaths = Object.keys(photoModules)
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  .map((k) => photoModules[k]);

type MediaItem = { url: string; type: 'image' | 'video' };
const MEDIA_ITEMS: MediaItem[] = [
  ...bodyPhotoPaths.map((url) => ({ url, type: 'image' as const })),
  ...videoPaths.map((url) => ({ url, type: 'video' as const })),
];

// --- 视觉配置 ---
const CONFIG = {
  colors: {
    emerald: '#004225', // 纯正祖母绿
    gold: '#FFD700',
    silver: '#ECEFF1',
    red: '#D32F2F',
    green: '#2E7D32',
    white: '#FFFFFF',   // 纯白色
    warmLight: '#FFD54F',
    lights: ['#FF0000', '#00FF00', '#0000FF', '#FFFF00'], // 彩灯
    // 拍立得边框颜色池 (复古柔和色系)
    borders: ['#FFFAF0', '#F0E68C', '#E6E6FA', '#FFB6C1', '#98FB98', '#87CEFA', '#FFDAB9'],
    // 圣诞元素颜色
    giftColors: ['#D32F2F', '#FFD700', '#1976D2', '#2E7D32'],
    candyColors: ['#FF0000', '#FFFFFF']
  },
  counts: {
    foliage: 6000,
    elements: 90,
    lights: 180
  },
  tree: { height: 22, radius: 9 }, // 树体尺寸
  photos: {
    // top 属性不再需要，因为已经移入 body
    body: bodyPhotoPaths
  }
};

// --- Shader Material (Foliage) ---
const FoliageMaterial = shaderMaterial(
  { uTime: 0, uColor: new THREE.Color(CONFIG.colors.emerald), uProgress: 0 },
  `uniform float uTime; uniform float uProgress; attribute vec3 aTargetPos; attribute float aRandom;
  varying vec2 vUv; varying float vMix;
  float cubicInOut(float t) { return t < 0.5 ? 4.0 * t * t * t : 0.5 * pow(2.0 * t - 2.0, 3.0) + 1.0; }
  void main() {
    vUv = uv;
    vec3 noise = vec3(sin(uTime * 1.5 + position.x), cos(uTime + position.y), sin(uTime * 1.5 + position.z)) * 0.15;
    float t = cubicInOut(uProgress);
    vec3 finalPos = mix(position, aTargetPos + noise, t);
    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_PointSize = (60.0 * (1.0 + aRandom)) / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
    vMix = t;
  }`,
  `uniform vec3 uColor; varying float vMix;
  void main() {
    float r = distance(gl_PointCoord, vec2(0.5)); if (r > 0.5) discard;
    vec3 finalColor = mix(uColor * 0.3, uColor * 1.2, vMix);
    gl_FragColor = vec4(finalColor, 1.0);
  }`
);
extend({ FoliageMaterial });

// --- Helper: Tree Shape ---
const getTreePosition = () => {
  const h = CONFIG.tree.height; const rBase = CONFIG.tree.radius;
  const y = (Math.random() * h) - (h / 2); const normalizedY = (y + (h/2)) / h;
  const currentRadius = rBase * (1 - normalizedY); const theta = Math.random() * Math.PI * 2;
  const r = Math.random() * currentRadius;
  return [r * Math.cos(theta), y, r * Math.sin(theta)];
};

// --- Component: Foliage ---
const Foliage = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const materialRef = useRef<any>(null);
  const { positions, targetPositions, randoms } = useMemo(() => {
    const count = CONFIG.counts.foliage;
    const positions = new Float32Array(count * 3); const targetPositions = new Float32Array(count * 3); const randoms = new Float32Array(count);
    const spherePoints = random.inSphere(new Float32Array(count * 3), { radius: 25 }) as Float32Array;
    for (let i = 0; i < count; i++) {
      positions[i*3] = spherePoints[i*3]; positions[i*3+1] = spherePoints[i*3+1]; positions[i*3+2] = spherePoints[i*3+2];
      const [tx, ty, tz] = getTreePosition();
      targetPositions[i*3] = tx; targetPositions[i*3+1] = ty; targetPositions[i*3+2] = tz;
      randoms[i] = Math.random();
    }
    return { positions, targetPositions, randoms };
  }, []);
  useFrame((rootState, delta) => {
    if (materialRef.current) {
      materialRef.current.uTime = rootState.clock.elapsedTime;
      const targetProgress = state === 'FORMED' ? 1 : 0;
      materialRef.current.uProgress = MathUtils.damp(materialRef.current.uProgress, targetProgress, 1.5, delta);
    }
  });
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-aTargetPos" args={[targetPositions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[randoms, 1]} />
      </bufferGeometry>
      {/* @ts-ignore */}
      <foliageMaterial ref={materialRef} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
};

// --- Component: Photo Ornaments (Double-Sided Polaroid, 1 per media item) ---
const PhotoOrnaments = ({
  state,
  onSelectMedia
}: {
  state: 'CHAOS' | 'FORMED';
  onSelectMedia: (mediaIndex: number) => void;
}) => {
  const imageTextures = useMemo(() => bodyPhotoPaths.map((url) => { const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; return t; }), []);
  const videoTextures = useMemo(() => videoPaths.map((url) => { const v = document.createElement('video'); v.src = url; v.loop = true; v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.play().catch(() => {}); const t = new THREE.VideoTexture(v); t.colorSpace = THREE.SRGBColorSpace; return t; }), []);
  const textures = useMemo(() => [...imageTextures, ...videoTextures], [imageTextures, videoTextures]);
  const count = MEDIA_ITEMS.length;
  const groupRef = useRef<THREE.Group>(null);

  const borderGeometry = useMemo(() => new THREE.PlaneGeometry(1.2, 1.5), []);
  const photoGeometry = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const scratchLook = useMemo(() => new THREE.Vector3(), []);

  const data = useMemo(() => {
    const h = CONFIG.tree.height;
    const rBase = CONFIG.tree.radius;
    return new Array(count).fill(0).map((_, i) => {
      const chaosAngle = i * 2.39996 + Math.random() * 0.4;
      const chaosRadius = 18 + Math.random() * 10;
      const chaosY = ((i + 0.5) / Math.max(1, count) - 0.5) * 20 + (Math.random() - 0.5) * 4;
      const chaosPos = new THREE.Vector3(
        chaosRadius * Math.cos(chaosAngle),
        chaosY,
        chaosRadius * Math.sin(chaosAngle)
      );

      const yNorm = (i + 0.5) / Math.max(1, count);
      const y = (yNorm - 0.5) * (h * 0.76);
      const currentRadius = (rBase * (1 - (y + h / 2) / h)) + 0.9;
      const theta = i * 2.39996;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const baseScale = 2.0 + (i % 2) * 0.3;
      const weight = 0.8 + Math.random() * 1.0;
      const borderColor = CONFIG.colors.borders[i % CONFIG.colors.borders.length];

      const rotationSpeed = {
        x: (Math.random() - 0.5) * 0.6,
        y: (Math.random() - 0.5) * 0.6,
        z: (Math.random() - 0.5) * 0.6
      };
      const chaosRotation = new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI);

      return {
        chaosPos, targetPos, scale: baseScale, weight,
        textureIndex: i,
        borderColor,
        currentPos: chaosPos.clone(),
        chaosRotation,
        rotationSpeed,
        wobbleOffset: Math.random() * 10,
        wobbleSpeed: 0.5 + Math.random() * 0.5
      };
    });
  }, [textures, count]);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;

    groupRef.current.children.forEach((group, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * (isFormed ? 0.8 * objData.weight : 0.5));
      group.position.copy(objData.currentPos);

      if (isFormed) {
         scratchLook.set(group.position.x * 2, group.position.y + 0.5, group.position.z * 2);
         group.lookAt(scratchLook);

         const wobbleX = Math.sin(time * objData.wobbleSpeed + objData.wobbleOffset) * 0.05;
         const wobbleZ = Math.cos(time * objData.wobbleSpeed * 0.8 + objData.wobbleOffset) * 0.05;
         group.rotation.x += wobbleX;
         group.rotation.z += wobbleZ;

      } else {
         group.rotation.x += delta * objData.rotationSpeed.x;
         group.rotation.y += delta * objData.rotationSpeed.y;
         group.rotation.z += delta * objData.rotationSpeed.z;
      }
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => (
        <group
          key={i}
          scale={[obj.scale, obj.scale, obj.scale]}
          rotation={state === 'CHAOS' ? obj.chaosRotation : [0,0,0]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectMedia(obj.textureIndex);
          }}
        >
          {/* 正面 */}
          <group position={[0, 0, 0.015]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={1.0}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial color={obj.borderColor} roughness={0.9} metalness={0} side={THREE.FrontSide} />
            </mesh>
          </group>
          {/* 背面 */}
          <group position={[0, 0, -0.015]} rotation={[0, Math.PI, 0]}>
            <mesh geometry={photoGeometry}>
              <meshStandardMaterial
                map={textures[obj.textureIndex]}
                roughness={0.5} metalness={0}
                emissive={CONFIG.colors.white} emissiveMap={textures[obj.textureIndex]} emissiveIntensity={1.0}
                side={THREE.FrontSide}
              />
            </mesh>
            <mesh geometry={borderGeometry} position={[0, -0.15, -0.01]}>
              <meshStandardMaterial color={obj.borderColor} roughness={0.9} metalness={0} side={THREE.FrontSide} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
};

// --- Component: Christmas Elements ---
const ChristmasElements = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.elements;
  const groupRef = useRef<THREE.Group>(null);

  const boxGeometry = useMemo(() => new THREE.BoxGeometry(0.8, 0.8, 0.8), []);
  const sphereGeometry = useMemo(() => new THREE.SphereGeometry(0.5, 16, 16), []);
  const caneGeometry = useMemo(() => new THREE.CylinderGeometry(0.15, 0.15, 1.2, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*60, (Math.random()-0.5)*60, (Math.random()-0.5)*60);
      const h = CONFIG.tree.height;
      const y = (Math.random() * h) - (h / 2);
      const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h/2)) / h)) * 0.95;
      const theta = Math.random() * Math.PI * 2;

      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));

      const type = Math.floor(Math.random() * 3);
      let color; let scale = 1;
      if (type === 0) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.8 + Math.random() * 0.4; }
      else if (type === 1) { color = CONFIG.colors.giftColors[Math.floor(Math.random() * CONFIG.colors.giftColors.length)]; scale = 0.6 + Math.random() * 0.4; }
      else { color = Math.random() > 0.5 ? CONFIG.colors.red : CONFIG.colors.white; scale = 0.7 + Math.random() * 0.3; }

      const rotationSpeed = { x: (Math.random()-0.5)*2.0, y: (Math.random()-0.5)*2.0, z: (Math.random()-0.5)*2.0 };
      return { type, chaosPos, targetPos, color, scale, currentPos: chaosPos.clone(), chaosRotation: new THREE.Euler(Math.random()*Math.PI, Math.random()*Math.PI, Math.random()*Math.PI), rotationSpeed };
    });
  }, [boxGeometry, sphereGeometry, caneGeometry]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    groupRef.current.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh;
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 1.5);
      mesh.position.copy(objData.currentPos);
      mesh.rotation.x += delta * objData.rotationSpeed.x; mesh.rotation.y += delta * objData.rotationSpeed.y; mesh.rotation.z += delta * objData.rotationSpeed.z;
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => {
        let geometry; if (obj.type === 0) geometry = boxGeometry; else if (obj.type === 1) geometry = sphereGeometry; else geometry = caneGeometry;
        return ( <mesh key={i} scale={[obj.scale, obj.scale, obj.scale]} geometry={geometry} rotation={obj.chaosRotation}>
          <meshStandardMaterial color={obj.color} roughness={0.3} metalness={0.4} emissive={obj.color} emissiveIntensity={0.2} />
        </mesh> )})}
    </group>
  );
};

// --- Component: Fairy Lights ---
const FairyLights = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const count = CONFIG.counts.lights;
  const groupRef = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.SphereGeometry(0.8, 8, 8), []);

  const data = useMemo(() => {
    return new Array(count).fill(0).map(() => {
      const chaosPos = new THREE.Vector3((Math.random()-0.5)*60, (Math.random()-0.5)*60, (Math.random()-0.5)*60);
      const h = CONFIG.tree.height; const y = (Math.random() * h) - (h / 2); const rBase = CONFIG.tree.radius;
      const currentRadius = (rBase * (1 - (y + (h/2)) / h)) + 0.3; const theta = Math.random() * Math.PI * 2;
      const targetPos = new THREE.Vector3(currentRadius * Math.cos(theta), y, currentRadius * Math.sin(theta));
      const color = CONFIG.colors.lights[Math.floor(Math.random() * CONFIG.colors.lights.length)];
      const speed = 2 + Math.random() * 3;
      return { chaosPos, targetPos, color, speed, currentPos: chaosPos.clone(), timeOffset: Math.random() * 100 };
    });
  }, []);

  useFrame((stateObj, delta) => {
    if (!groupRef.current) return;
    const isFormed = state === 'FORMED';
    const time = stateObj.clock.elapsedTime;
    groupRef.current.children.forEach((child, i) => {
      const objData = data[i];
      const target = isFormed ? objData.targetPos : objData.chaosPos;
      objData.currentPos.lerp(target, delta * 2.0);
      const mesh = child as THREE.Mesh;
      mesh.position.copy(objData.currentPos);
      const intensity = (Math.sin(time * objData.speed + objData.timeOffset) + 1) / 2;
      if (mesh.material) { (mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = isFormed ? 3 + intensity * 4 : 0; }
    });
  });

  return (
    <group ref={groupRef}>
      {data.map((obj, i) => ( <mesh key={i} scale={[0.15, 0.15, 0.15]} geometry={geometry}>
          <meshStandardMaterial color={obj.color} emissive={obj.color} emissiveIntensity={0} toneMapped={false} />
        </mesh> ))}
    </group>
  );
};

// --- Component: Top Star (No Photo, Pure Gold 3D Star) ---
const TopStar = ({ state }: { state: 'CHAOS' | 'FORMED' }) => {
  const groupRef = useRef<THREE.Group>(null);

  const starShape = useMemo(() => {
    const shape = new THREE.Shape();
    const outerRadius = 1.3; const innerRadius = 0.7; const points = 5;
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
      i === 0 ? shape.moveTo(radius*Math.cos(angle), radius*Math.sin(angle)) : shape.lineTo(radius*Math.cos(angle), radius*Math.sin(angle));
    }
    shape.closePath();
    return shape;
  }, []);

  const starGeometry = useMemo(() => {
    return new THREE.ExtrudeGeometry(starShape, {
      depth: 0.4, // 增加一点厚度
      bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 3,
    });
  }, [starShape]);

  // 纯金材质
  const goldMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    color: CONFIG.colors.gold,
    emissive: CONFIG.colors.gold,
    emissiveIntensity: 1.5, // 适中亮度，既发光又有质感
    roughness: 0.1,
    metalness: 1.0,
  }), []);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * 0.5;
      const targetScale = state === 'FORMED' ? 1 : 0;
      groupRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), delta * 3);
    }
  });

  return (
    <group ref={groupRef} position={[0, CONFIG.tree.height / 2 + 1.8, 0]}>
      <Float speed={2} rotationIntensity={0.2} floatIntensity={0.2}>
        <mesh geometry={starGeometry} material={goldMaterial} />
      </Float>
    </group>
  );
};

// --- Main Scene Experience ---
const Experience = ({
  sceneState,
  rotationSpeed,
  onSelectMedia
}: {
  sceneState: 'CHAOS' | 'FORMED';
  rotationSpeed: number;
  onSelectMedia: (mediaIndex: number) => void;
}) => {
  const controlsRef = useRef<any>(null);
  useFrame(() => {
    if (controlsRef.current) {
      controlsRef.current.setAzimuthalAngle(controlsRef.current.getAzimuthalAngle() + rotationSpeed);
      controlsRef.current.update();
    }
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 8, 60]} fov={45} />
      <OrbitControls ref={controlsRef} enablePan={false} enableZoom={true} minDistance={30} maxDistance={120} autoRotate={rotationSpeed === 0 && sceneState === 'FORMED'} autoRotateSpeed={0.3} maxPolarAngle={Math.PI / 1.7} />

      <color attach="background" args={['#000300']} />
      <Stars radius={100} depth={50} count={1500} factor={4} saturation={0} fade speed={1} />

      <ambientLight intensity={0.5} color="#003311" />
      <hemisphereLight args={['#ffd54f', '#002211', 0.6]} />
      <pointLight position={[30, 30, 30]} intensity={100} color={CONFIG.colors.warmLight} />
      <pointLight position={[-30, 10, -30]} intensity={50} color={CONFIG.colors.gold} />
      <pointLight position={[0, -20, 10]} intensity={30} color="#ffffff" />

      <group position={[0, -6, 0]}>
        <Foliage state={sceneState} />
        <Suspense fallback={null}>
           {MEDIA_ITEMS.length > 0 && (
             <PhotoOrnaments
               state={sceneState}
               onSelectMedia={onSelectMedia}
             />
           )}
           <ChristmasElements state={sceneState} />
           <FairyLights state={sceneState} />
           <TopStar state={sceneState} />
        </Suspense>
        <Sparkles count={180} scale={45} size={7} speed={0.4} opacity={0.45} color={CONFIG.colors.silver} />
      </group>
    </>
  );
};

// --- Gesture Controller ---
const GestureController = ({
  onGesture,
  onMove,
  onStatus,
  onSwipe,
  onPinch
}: {
  onGesture: (s: 'CHAOS' | 'FORMED') => void;
  onMove: (speed: number) => void;
  onStatus: (msg: string) => void;
  onSwipe: (dir: 1 | -1) => void;
  onPinch: () => void;
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);

  const callbacksRef = useRef({ onGesture, onMove, onStatus, onSwipe, onPinch });
  callbacksRef.current = { onGesture, onMove, onStatus, onSwipe, onPinch };

  const isPinchingRef = useRef(false);
  const pinchStartRef = useRef(0);
  const swipeHistoryRef = useRef<{ x: number; t: number }[]>([]);
  const lastSwipeTimeRef = useRef(0);
  const lastInferRef = useRef(0);

  useEffect(() => {
    let gestureRecognizer: GestureRecognizer;
    let requestRef: number;
    let streamRef: MediaStream | null = null;
    let cancelled = false;

    const setup = async () => {
      callbacksRef.current.onStatus("ĐANG TẢI AI...");
      try {
        const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm");
        if (cancelled) return;
        gestureRecognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task",
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1
        });
        if (cancelled) return;
        callbacksRef.current.onStatus("ĐANG XIN QUYỀN CAMERA...");
        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          streamRef = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
          if (cancelled) {
            streamRef.getTracks().forEach((t) => t.stop());
            return;
          }
          if (videoRef.current) {
            videoRef.current.srcObject = streamRef;
            await videoRef.current.play().catch(() => {});
            callbacksRef.current.onStatus("AI SẴN SÀNG: HÃY GIƠ TAY");
            predictWebcam();
          }
        } else {
          callbacksRef.current.onStatus("LỖI: CHƯA CẤP QUYỀN CAMERA");
        }
      } catch (err: any) {
        if (!cancelled) {
          callbacksRef.current.onStatus(`LỖI: ${err?.message || 'KHÔNG TẢI ĐƯỢC MÔ HÌNH'}`);
        }
      }
    };

    const predictWebcam = () => {
      if (cancelled) return;
      if (gestureRecognizer && videoRef.current && videoRef.current.videoWidth > 0) {
        const now = performance.now();
        if (now - lastInferRef.current >= 66) {
          lastInferRef.current = now;
          const results = gestureRecognizer.recognizeForVideo(videoRef.current, Date.now());

          if (results.landmarks.length > 0) {
            const lm = results.landmarks[0];
            const topGesture = results.gestures[0]?.[0];
            const name = topGesture?.categoryName ?? '';
            const score = topGesture?.score ?? 0;

            // 1. Pinch detection (🤏): thumb tip (4) & index tip (8)
            const pinchDist = Math.hypot(lm[4].x - lm[8].x, lm[4].y - lm[8].y);
            const handScale = Math.max(0.05, Math.hypot(lm[0].x - lm[9].x, lm[0].y - lm[9].y));
            const pinchRatio = pinchDist / handScale;
            const rawPinch = pinchRatio < 0.30 && !(name === "Closed_Fist" && score > 0.5);

            if (!isPinchingRef.current) {
              if (rawPinch) {
                if (pinchStartRef.current === 0) pinchStartRef.current = now;
                if (now - pinchStartRef.current >= 120) {
                  isPinchingRef.current = true;
                  callbacksRef.current.onPinch();
                  callbacksRef.current.onStatus("🤏 ĐÃ NHẶT ẢNH");
                }
              } else {
                pinchStartRef.current = 0;
              }
            } else if (pinchRatio > 0.40) {
              isPinchingRef.current = false;
              pinchStartRef.current = 0;
            }

            // 2. Swipe detection (👋 lướt tay trái/phải)
            swipeHistoryRef.current.push({ x: lm[9].x, t: now });
            swipeHistoryRef.current = swipeHistoryRef.current.filter((pt) => now - pt.t <= 450);
            if (now - lastSwipeTimeRef.current > 550 && swipeHistoryRef.current.length >= 2) {
              const dx = lm[9].x - swipeHistoryRef.current[0].x;
              if (dx < -0.11) {
                callbacksRef.current.onSwipe(1);
                callbacksRef.current.onStatus("👋 LƯỚT PHẢI → ẢNH TIẾP THEO");
                swipeHistoryRef.current = [];
                lastSwipeTimeRef.current = now;
              } else if (dx > 0.11) {
                callbacksRef.current.onSwipe(-1);
                callbacksRef.current.onStatus("👋 LƯỚT TRÁI ← ẢNH TRƯỚC");
                swipeHistoryRef.current = [];
                lastSwipeTimeRef.current = now;
              }
            }

            // 3. Open_Palm / Closed_Fist
            if (!isPinchingRef.current && score > 0.5) {
              if (name === "Open_Palm") callbacksRef.current.onGesture("CHAOS");
              if (name === "Closed_Fist") callbacksRef.current.onGesture("FORMED");
            }

            // 4. Gentle azimuth rotation
            if (!isPinchingRef.current) {
              const speed = (0.5 - lm[0].x) * 0.12;
              callbacksRef.current.onMove(Math.abs(speed) > 0.01 ? speed : 0);
            } else {
              callbacksRef.current.onMove(0);
            }
          } else {
            callbacksRef.current.onMove(0);
            swipeHistoryRef.current = [];
          }
        }
      }
      requestRef = requestAnimationFrame(predictWebcam);
    };

    setup();
    return () => {
      cancelled = true;
      cancelAnimationFrame(requestRef);
      if (streamRef) streamRef.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <video
      ref={videoRef}
      style={{ opacity: 0, position: 'fixed', top: 0, right: 0, width: '1px', zIndex: -1, pointerEvents: 'none', transform: 'scaleX(-1)' }}
      playsInline
      muted
      autoPlay
    />
  );
};

// --- App Entry ---
export default function GrandTreeApp() {
  const [sceneState, setSceneState] = useState<'CHAOS' | 'FORMED'>('CHAOS');
  const [rotationSpeed, setRotationSpeed] = useState(0);
  const [aiStatus, setAiStatus] = useState("ĐANG KHỞI ĐỘNG...");
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [pickedUpIndex, setPickedUpIndex] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(true);
  const [videoMuted, setVideoMuted] = useState(false);
  const viewerVideoRef = useRef<HTMLVideoElement>(null);

  const [isMobile, setIsMobile] = useState(window.innerWidth < 640);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const currentPickedItem = pickedUpIndex !== null ? MEDIA_ITEMS[pickedUpIndex] : null;

  useEffect(() => {
    if (!currentPickedItem || currentPickedItem.type !== 'video') return;
    const v = viewerVideoRef.current;
    if (!v) return;
    v.muted = false;
    v.volume = 1;
    setVideoMuted(false);
    v.play().catch(() => {
      v.muted = true;
      setVideoMuted(true);
      v.play().catch(() => {});
    });
  }, [pickedUpIndex, currentPickedItem]);

  const handleGesture = useCallback((next: 'CHAOS' | 'FORMED') => {
    setSceneState(next);
    if (next === 'FORMED') {
      setPickedUpIndex(null);
    }
  }, []);

  const handleSwipe = useCallback((dir: 1 | -1) => {
    if (showGuide || MEDIA_ITEMS.length === 0) return;
    setFocusedIndex((prev) => {
      const next = (prev + dir + MEDIA_ITEMS.length) % MEDIA_ITEMS.length;
      if (pickedUpIndex !== null) setPickedUpIndex(next);
      return next;
    });
  }, [showGuide, pickedUpIndex]);

  const handlePinch = useCallback(() => {
    if (showGuide || MEDIA_ITEMS.length === 0) return;
    setPickedUpIndex((prev) => (prev === null ? focusedIndex : prev));
  }, [showGuide, focusedIndex]);

  const handleSelectMedia = useCallback((idx: number) => {
    if (MEDIA_ITEMS.length === 0) return;
    const safeIdx = ((idx % MEDIA_ITEMS.length) + MEDIA_ITEMS.length) % MEDIA_ITEMS.length;
    setFocusedIndex(safeIdx);
    setPickedUpIndex(safeIdx);
  }, []);

  return (
    <div style={{ width: '100vw', height: '100dvh', backgroundColor: '#000', position: 'relative', overflow: 'hidden' }}>
      <div style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0, zIndex: 1 }}>
        <Canvas dpr={[1, 1.5]} gl={{ toneMapping: THREE.ReinhardToneMapping }}>
          <Experience
            sceneState={sceneState}
            rotationSpeed={pickedUpIndex !== null ? 0 : rotationSpeed}
            onSelectMedia={handleSelectMedia}
          />
        </Canvas>
      </div>
      <GestureController
        onGesture={handleGesture}
        onMove={setRotationSpeed}
        onStatus={setAiStatus}
        onSwipe={handleSwipe}
        onPinch={handlePinch}
      />

      {/* UI - Stats */}
      <div style={{ position: 'absolute', ...(isMobile ? { top: '60px', left: '16px' } : { bottom: '30px', left: '40px' }), color: '#888', zIndex: 10, fontFamily: 'sans-serif', userSelect: 'none' }}>
        <div style={{ marginBottom: '15px' }}>
          <p style={{ fontSize: '10px', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '4px' }}>Kỷ niệm</p>
          <p style={{ fontSize: '24px', color: '#FFD700', fontWeight: 'bold', margin: 0 }}>
            {MEDIA_ITEMS.length.toLocaleString()} <span style={{ fontSize: '10px', color: '#555', fontWeight: 'normal' }}>KỶ NIỆM</span>
          </p>
        </div>
        <div>
          <p style={{ fontSize: '10px', letterSpacing: '2px', textTransform: 'uppercase', marginBottom: '4px' }}>Lá thông</p>
          <p style={{ fontSize: '24px', color: '#004225', fontWeight: 'bold', margin: 0 }}>
            {(CONFIG.counts.foliage / 1000).toFixed(0)}K <span style={{ fontSize: '10px', color: '#555', fontWeight: 'normal' }}>LÁ KIM LỤC BẢO</span>
          </p>
        </div>
      </div>

      {/* UI - Buttons */}
      <div style={{ position: 'absolute', ...(isMobile ? { bottom: '20px', left: '16px', right: '16px', justifyContent: 'center', flexWrap: 'wrap' as const } : { bottom: '30px', right: '40px' }), zIndex: 10, display: 'flex', gap: '10px' }}>
        <button onClick={() => setShowGuide(true)} style={{ padding: '12px 14px', backgroundColor: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255, 215, 0, 0.6)', color: '#FFD700', fontFamily: 'sans-serif', fontSize: '12px', fontWeight: 'bold', cursor: 'pointer', backdropFilter: 'blur(4px)' }}>
          {isMobile ? '❓' : '❓ Hướng dẫn'}
        </button>
        <button onClick={() => setSceneState(s => s === 'CHAOS' ? 'FORMED' : 'CHAOS')} style={{ padding: isMobile ? '12px 18px' : '12px 30px', backgroundColor: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255, 215, 0, 0.5)', color: '#FFD700', fontFamily: 'serif', fontSize: '14px', fontWeight: 'bold', letterSpacing: isMobile ? '1px' : '3px', textTransform: 'uppercase', cursor: 'pointer', backdropFilter: 'blur(4px)' }}>
           {sceneState === 'CHAOS' ? 'Ghép cây thông' : 'Tản ra'}
        </button>
      </div>

      {/* UI - AI Status */}
      <div style={{ position: 'absolute', top: '20px', left: '50%', transform: 'translateX(-50%)', color: aiStatus.includes('LỖI') ? '#FF0000' : 'rgba(255, 215, 0, 0.4)', fontSize: '10px', letterSpacing: '2px', zIndex: 10, background: 'rgba(0,0,0,0.5)', padding: '4px 8px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
        {aiStatus}
      </div>

      {/* UI - Enlarged Polaroid Viewer Overlay */}
      {currentPickedItem && pickedUpIndex !== null && (
        <div
          onClick={() => setPickedUpIndex(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 50,
            backgroundColor: 'rgba(0, 0, 0, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#FFFAF0',
              padding: '14px 14px 18px 14px',
              borderRadius: '6px',
              boxShadow: '0 20px 60px rgba(255, 215, 0, 0.25)',
              maxWidth: '90vw',
              maxHeight: '85dvh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px'
            }}
          >
            {currentPickedItem.type === 'image' ? (
              <img
                src={currentPickedItem.url}
                alt={`Kỷ niệm ${pickedUpIndex + 1}`}
                style={{ maxWidth: '100%', maxHeight: '62dvh', objectFit: 'contain', display: 'block', borderRadius: '2px' }}
              />
            ) : (
              <>
                <video
                  ref={viewerVideoRef}
                  key={currentPickedItem.url}
                  src={currentPickedItem.url}
                  autoPlay
                  loop
                  playsInline
                  controls
                  style={{ maxWidth: '100%', maxHeight: '58dvh', display: 'block', borderRadius: '2px' }}
                />
                {videoMuted && (
                  <button
                    onClick={() => {
                      const v = viewerVideoRef.current;
                      if (v) {
                        v.muted = false;
                        v.volume = 1;
                        v.play().catch(() => {});
                        setVideoMuted(false);
                      }
                    }}
                    style={{ padding: '6px 14px', border: 'none', borderRadius: '999px', background: '#FFD700', color: '#05160C', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
                  >
                    🔊 Bật tiếng
                  </button>
                )}
              </>
            )}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '10px', fontFamily: 'sans-serif', color: '#333' }}>
              <button
                onClick={() => handleSwipe(-1)}
                style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', color: '#333', cursor: 'pointer', fontWeight: 'bold' }}
              >
                ◀
              </button>
              <span style={{ fontSize: '13px', fontWeight: 'bold' }}>
                Kỷ niệm {pickedUpIndex + 1} / {MEDIA_ITEMS.length}
              </span>
              <button
                onClick={() => handleSwipe(1)}
                style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: '4px', background: '#fff', color: '#333', cursor: 'pointer', fontWeight: 'bold' }}
              >
                ▶
              </button>
              <button
                onClick={() => setPickedUpIndex(null)}
                style={{ padding: '6px 12px', border: 'none', borderRadius: '4px', background: '#111', color: '#FFD700', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
              >
                ✕ Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UI - Welcome Control Guide Modal */}
      {showGuide && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100,
            backgroundColor: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            style={{
              maxWidth: '440px',
              width: '90vw',
              maxHeight: '85dvh',
              overflowY: 'auto',
              backgroundColor: 'rgba(5, 22, 12, 0.96)',
              border: '1px solid #FFD700',
              borderRadius: '14px',
              padding: '24px',
              color: '#F5F5F5',
              fontFamily: 'sans-serif',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7)'
            }}
          >
            <h2 style={{ margin: '0 0 8px 0', color: '#FFD700', fontSize: '20px', textAlign: 'center' }}>
              🎄 Hướng dẫn điều khiển Cây thông
            </h2>
            <p style={{ margin: '0 0 18px 0', fontSize: '13px', color: '#C8E6C9', textAlign: 'center', lineHeight: 1.5 }}>
              Dùng cử chỉ tay trước camera hoặc chạm trực tiếp trên màn hình:
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px', lineHeight: 1.45 }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '20px' }}>✊</span>
                <div>
                  <strong style={{ color: '#FFD700' }}>Nắm tay</strong> — Ghép thành cây thông (hoặc đóng ảnh đang xem)
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '20px' }}>🖐</span>
                <div>
                  <strong style={{ color: '#FFD700' }}>Mở bàn tay</strong> — Bung cây thông thành các kỷ niệm
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '20px' }}>🤏</span>
                <div>
                  <strong style={{ color: '#FFD700' }}>Nhúm 2 ngón tay</strong> — Nhặt ảnh / video lên xem to (video tự phát có tiếng)
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '20px' }}>👋</span>
                <div>
                  <strong style={{ color: '#FFD700' }}>Lướt tay trái / phải</strong> — Chuyển sang ảnh, video khác
                </div>
              </div>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '20px' }}>👆</span>
                <div>
                  <strong style={{ color: '#FFD700' }}>Chạm & kéo màn hình</strong> — Xoay cây thông, chạm trực tiếp vào ảnh/video để mở xem
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowGuide(false)}
              style={{
                marginTop: '22px',
                width: '100%',
                padding: '12px 20px',
                backgroundColor: '#FFD700',
                color: '#05160C',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 'bold',
                fontSize: '15px',
                cursor: 'pointer'
              }}
            >
              Bắt đầu khám phá 🎄
            </button>
          </div>
        </div>
      )}
    </div>
  );
}