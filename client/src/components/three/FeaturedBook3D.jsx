import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { resolveMediaUrl } from '@/services/api';
import NovelCover from '@/components/catalog/NovelCover';
import {
  createPageEdgeTexture,
  createSpineTexture,
  createFrontCoverTexture,
  createBackCoverTexture,
} from '@/components/three/bookTextures';

/**
 * Procedural Contact Shadow Texture
 * Soft gaussian blurred ellipse matching the book's footprint on the stage floor.
 */
function createContactShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 120);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.75)');
    grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.45)');
    grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.15)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function replaceMaterialMap(material, nextTexture) {
  if (!material) return;
  const previousMap = material.map;
  material.map = nextTexture;
  material.needsUpdate = true;
  if (previousMap && previousMap !== nextTexture) {
    previousMap.dispose();
  }
}

/**
 * FeaturedBook3D Component
 * Genuine WebGL 3D physical hardcover book model powered by Three.js.
 * Features realistic cover texture (with typographic hardcover fallback), visible curved spine
 * with gold foil accents, layered page block thickness, soft floor shadow, ambient/specular
 * lighting, smooth idle floating, and interactive pointer drag rotation.
 */
export default function FeaturedBook3D({
  novel,
  volumeIndex = 0,
  onSelectNovel,
  isPaused = false,
  className = '',
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const [webglError, setWebglError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // References for Three.js scene instances
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const bookMeshRef = useRef(null);
  const shadowMeshRef = useRef(null);
  const animFrameIdRef = useRef(null);
  const lastBookKeyRef = useRef(null);

  // Interaction tracking
  const pointerPosRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const dragRotationRef = useRef({ x: 0, y: 0 });
  const isPointerDownRef = useRef(false);
  const hasMovedRef = useRef(false);
  const isVisibleRef = useRef(true);

  // Base presentation resting angles
  const BASE_ROTATION_Y = -0.34;
  const BASE_ROTATION_X = 0.12;

  // Initialize Three.js Scene
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    // Check WebGL availability before instantiating renderer
    const checkWebGL = () => {
      try {
        const testCanvas = document.createElement('canvas');
        return Boolean(
          window.WebGLRenderingContext &&
            (testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl'))
        );
      } catch (_) {
        return false;
      }
    };

    if (!checkWebGL()) {
      setWebglError(true);
      return;
    }

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(container.clientWidth || 320, container.clientHeight || 420, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      rendererRef.current = renderer;
    } catch (e) {
      console.warn('WebGL not supported or context initialization failed:', e);
      setWebglError(true);
      return;
    }

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const initialAspect =
      container.clientWidth > 0 && container.clientHeight > 0
        ? container.clientWidth / container.clientHeight
        : 320 / 420;
    const camera = new THREE.PerspectiveCamera(34, initialAspect, 0.1, 50);
    camera.position.set(0, 0.1, 6.3);

    // =========================================================================
    // Lighting Setup: Warm Key Light + Specular Fill + Balanced Ambient
    // =========================================================================
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.4);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff8ee, 2.2);
    keyLight.position.set(3.5, 5, 4.5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdde8ff, 1.0);
    fillLight.position.set(-4, 2, -3);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xc5a059, 0.8);
    rimLight.position.set(0, -4, 2);
    scene.add(rimLight);

    // =========================================================================
    // Book Geometry & Materials (novel-specific maps are populated below)
    // =========================================================================
    // Hardcover proportions: Width: 2.15, Height: 3.12, Thickness: 0.38
    const bookGeometry = new THREE.BoxGeometry(2.15, 3.12, 0.38);

    const pageEdgeTexture = createPageEdgeTexture();
    const pageEdgeMaterial = new THREE.MeshStandardMaterial({
      map: pageEdgeTexture,
      roughness: 0.88,
      metalness: 0.02,
    });

    const spineMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.42,
      metalness: 0.15,
    });

    const backCoverMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.45,
      metalness: 0.12,
    });

    const frontCoverMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.32,
      metalness: 0.08,
    });

    // Material array: [+X (pages), -X (spine), +Y (top pages), -Y (bottom pages), +Z (front), -Z (back)]
    const materials = [
      pageEdgeMaterial,   // +X: Right page block
      spineMaterial,      // -X: Left book spine
      pageEdgeMaterial,   // +Y: Top page block
      pageEdgeMaterial,   // -Y: Bottom page block
      frontCoverMaterial, // +Z: Front cover
      backCoverMaterial,  // -Z: Back cover
    ];

    const bookMesh = new THREE.Mesh(bookGeometry, materials);
    bookMesh.position.set(0, 0, 0);
    bookMesh.rotation.set(BASE_ROTATION_X, BASE_ROTATION_Y, 0);
    scene.add(bookMesh);
    bookMeshRef.current = bookMesh;

    // =========================================================================
    // Contact Shadow Plane
    // =========================================================================
    const shadowGeo = new THREE.PlaneGeometry(3.6, 2.2);
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.set(0, -1.82, 0);
    shadowMesh.rotation.x = -Math.PI / 2;
    scene.add(shadowMesh);
    shadowMeshRef.current = shadowMesh;

    // =========================================================================
    // Render & Animation Loop
    // =========================================================================
    const clock = new THREE.Clock();

    const animate = () => {
      animFrameIdRef.current = requestAnimationFrame(animate);

      if (!isVisibleRef.current) return;

      clock.getDelta();
      const elapsedTime = clock.getElapsedTime();

      // Check reduced motion
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      // Smooth pointer parallax easing
      pointerPosRef.current.x += (pointerPosRef.current.targetX - pointerPosRef.current.x) * 0.06;
      pointerPosRef.current.y += (pointerPosRef.current.targetY - pointerPosRef.current.y) * 0.06;

      if (bookMeshRef.current) {
        if (isPointerDownRef.current) {
          // User is actively dragging: direct rotation control
          bookMeshRef.current.rotation.y = dragRotationRef.current.y;
          bookMeshRef.current.rotation.x = dragRotationRef.current.x;
        } else {
          // Returning smoothly to base angle + resting float
          const floatOffset = prefersReduced ? 0 : Math.sin(elapsedTime * 1.5) * 0.06;
          const floatRotY = prefersReduced ? 0 : Math.sin(elapsedTime * 1.1) * 0.035;
          const floatRotX = prefersReduced ? 0 : Math.cos(elapsedTime * 1.3) * 0.02;

          const targetY = BASE_ROTATION_Y + pointerPosRef.current.x * 0.25 + floatRotY;
          const targetX = BASE_ROTATION_X - pointerPosRef.current.y * 0.18 + floatRotX;

          bookMeshRef.current.rotation.y += (targetY - bookMeshRef.current.rotation.y) * 0.08;
          bookMeshRef.current.rotation.x += (targetX - bookMeshRef.current.rotation.x) * 0.08;
          bookMeshRef.current.position.y += (floatOffset - bookMeshRef.current.position.y) * 0.08;

          // Shadow reacts dynamically to book height
          if (shadowMeshRef.current) {
            const shadowScale = 1 - Math.abs(floatOffset) * 0.8;
            shadowMeshRef.current.scale.set(shadowScale, shadowScale, 1);
            shadowMeshRef.current.material.opacity = 0.55 - floatOffset * 0.8;
          }
        }
      }

      renderer.render(scene, camera);
    };

    animFrameIdRef.current = requestAnimationFrame(animate);

    // =========================================================================
    // Resize Observer for Aspect Ratio Stability
    // =========================================================================
    const handleResize = () => {
      if (!container || !renderer) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // =========================================================================
    // Intersection Observer (Pauses loop when off-screen)
    // =========================================================================
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      isVisibleRef.current = entry.isIntersecting;
    });
    intersectionObserver.observe(container);

    return () => {
      if (animFrameIdRef.current) {
        cancelAnimationFrame(animFrameIdRef.current);
      }
      resizeObserver.disconnect();
      intersectionObserver.disconnect();

      // Memory Cleanup & WebGL Resource Deallocation
      bookGeometry.dispose();
      const uniqueMaterials = new Set(materials);
      uniqueMaterials.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
      shadowGeo.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      renderer.dispose();
      bookMeshRef.current = null;
      lastBookKeyRef.current = null;
    };
  }, []);

  // Populate & update Cover, Spine and Back Materials on mount and whenever novel or volume changes
  useEffect(() => {
    if (!bookMeshRef.current) return;

    const materials = bookMeshRef.current.material;
    if (!Array.isArray(materials)) return;

    const nextBookKey = `${novel?.id ?? 'default'}:${volumeIndex}`;
    if (lastBookKeyRef.current !== null && lastBookKeyRef.current !== nextBookKey) {
      // Cinematic flip transition effect when switching between volumes
      bookMeshRef.current.rotation.y += 0.25;
    }
    lastBookKeyRef.current = nextBookKey;

    let cancelled = false;

    // Apply spine and back cover textures
    const spineTexture = createSpineTexture(novel, volumeIndex + 1);
    replaceMaterialMap(materials[1], spineTexture);

    const backTexture = createBackCoverTexture(novel);
    replaceMaterialMap(materials[5], backTexture);

    // Always immediately apply typographic front cover fallback so front face never
    // stretches the spine texture, shows a stale previous cover, or goes blank on error.
    const fallbackFront = createFrontCoverTexture(novel, volumeIndex + 1);
    replaceMaterialMap(materials[4], fallbackFront);

    // Upgrade front cover asynchronously when novel.cover_object loads cleanly
    const resolvedCoverUrl = resolveMediaUrl(novel?.cover_object);
    if (resolvedCoverUrl) {
      const textureLoader = new THREE.TextureLoader();
      if (/^https?:/i.test(resolvedCoverUrl)) {
        textureLoader.setCrossOrigin('anonymous');
      }
      textureLoader.load(
        resolvedCoverUrl,
        (loadedTexture) => {
          if (cancelled) {
            loadedTexture.dispose();
            return;
          }
          loadedTexture.colorSpace = THREE.SRGBColorSpace;
          replaceMaterialMap(materials[4], loadedTexture);
        },
        undefined,
        () => {
          // Load error handled gracefully: typographic createFrontCoverTexture stays active
        }
      );
    }

    return () => {
      cancelled = true;
    };
  }, [
    novel?.id,
    novel?.cover_object,
    novel?.title,
    novel?.author_username,
    novel?.global_tone,
    novel?.narrator_name,
    novel?.synopsis,
    volumeIndex,
  ]);

  // Pointer Parallax (mousemove over stage)
  const handlePointerMove = useCallback((e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);

    if (isPointerDownRef.current) {
      const deltaX = (e.clientX - dragStartRef.current.x) * 0.012;
      const deltaY = (e.clientY - dragStartRef.current.y) * 0.012;

      if (Math.abs(deltaX) > 0.02 || Math.abs(deltaY) > 0.02) {
        hasMovedRef.current = true;
      }

      dragRotationRef.current.y += deltaX;
      // Clamp vertical tilt to avoid flipping upside down
      dragRotationRef.current.x = Math.max(
        -0.45,
        Math.min(0.65, dragRotationRef.current.x + deltaY)
      );

      dragStartRef.current = { x: e.clientX, y: e.clientY };
    } else {
      pointerPosRef.current.targetX = Math.max(-1, Math.min(1, x));
      pointerPosRef.current.targetY = Math.max(-1, Math.min(1, y));
    }
  }, []);

  const handlePointerDown = useCallback((e) => {
    isPointerDownRef.current = true;
    hasMovedRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    if (bookMeshRef.current) {
      dragRotationRef.current = {
        x: bookMeshRef.current.rotation.x,
        y: bookMeshRef.current.rotation.y,
      };
    }
    setIsDragging(true);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);

  const handlePointerUp = useCallback(
    (e) => {
      isPointerDownRef.current = false;
      setIsDragging(false);
      e.currentTarget.releasePointerCapture?.(e.pointerId);

      // If user did not drag, treat as click to open novel
      if (!hasMovedRef.current && onSelectNovel && novel?.id) {
        onSelectNovel(novel.id);
      }
    },
    [onSelectNovel, novel?.id]
  );

  const handlePointerLeave = useCallback(() => {
    pointerPosRef.current.targetX = 0;
    pointerPosRef.current.targetY = 0;
    if (isPointerDownRef.current) {
      isPointerDownRef.current = false;
      setIsDragging(false);
    }
  }, []);

  // Graceful CSS Fallback when WebGL is unavailable
  if (webglError) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelectNovel && novel?.id && onSelectNovel(novel.id)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && onSelectNovel && novel?.id) {
            e.preventDefault();
            onSelectNovel(novel.id);
          }
        }}
        className={`relative w-52 sm:w-60 lg:w-64 aspect-[2/3] tilted-cover cursor-pointer group rounded-xl overflow-hidden shadow-2xl ${className}`}
        title={novel?.title}
      >
        <NovelCover
          title={novel?.title || 'Untitled Volume'}
          author={novel?.author_username}
          coverUrl={novel?.cover_object}
          id={novel?.id}
          index={volumeIndex}
          className="w-full h-full rounded-xl"
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      className={`relative w-64 sm:w-72 lg:w-80 h-[380px] sm:h-[420px] lg:h-[460px] flex items-center justify-center select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      } ${className}`}
      aria-label={`Interactive 3D book model of ${novel?.title || 'Featured Novel'}. Click and drag to rotate, or click to explore.`}
      role="region"
      title={`${novel?.title} • Drag to rotate 3D book, click to open`}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block focus:outline-none"
        tabIndex={0}
      />

      {/* Floating 3D Interaction Hint Badge */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 pointer-events-none opacity-0 group-hover:opacity-100 sm:opacity-85 transition-opacity duration-300 z-20">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[10px] font-mono uppercase text-white/95 shadow-md whitespace-nowrap">
          <svg viewBox="0 0 24 24" className="w-3 h-3 text-[#C5A059]" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M4 12a8 8 0 0 1 14.93-4M20 12a8 8 0 0 1-14.93 4" strokeLinecap="round" />
            <path d="M19 8h-4V4M5 16h4v4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Drag 360° • Click to Open</span>
        </span>
      </div>
    </div>
  );
}
