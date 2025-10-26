import Webcam from "react-webcam";
import { useEffect, useRef, useState, useCallback } from "react";
import * as cam from "@mediapipe/camera_utils";
import { FaceMesh } from "@mediapipe/face_mesh";
import { getFaceEllipse, getCheekEllipses, analyzeFaceShape, rankShapesByMetrics } from "./makeupComps/faceAnalysis";
import { drawBlush } from "./makeupComps/faceBlush";
import { estimateSkinTone, recommendBlushColor, classifySkinGroup, classifyUndertone } from "./makeupComps/toneAnalysis";
// import { useAgent } from "agents/react";
import { emitLandmarks } from "../events/landmarks";
import { emitLog } from "../events/logs";
import { beginFaceAnalysis, setFaceAnalysis, useFaceAnalysis } from "./makeupComps/faceAnalysisState";
import { Camera, RotateCcw } from "lucide-react";



const FaceDetector = () => {
    const webcamRef = useRef<Webcam | null>(null); // Reference to the webcam
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [faceDetected, setFaceDetected] = useState<boolean>(false);
    const [isDetecting, setIsDetecting] = useState<boolean>(false);
    const [printFaceLandmarks, setPrintFaceLandmarks] = useState<boolean>(false);
    const [blushEnabled] = useState<boolean>(false);
    const [blushIntensity] = useState<number>(0.6);
    const [blushColor] = useState<{ h: number; s: number; l: number }>({ h: 350, s: 60, l: 70 });
    const [autoBlushColor] = useState<boolean>(false);
    const cameraRef = useRef<cam.Camera | null>(null);
    const lastPointsRef = useRef<Array<{ x: number; y: number }> | null>(null);
    const [capturedImage, setCapturedImage] = useState<string | null>(null);

    // Global analysis state (controls what to draw as guides)
    const fa = useFaceAnalysis();

    const onResults = useCallback((results: any) => {
        const canvasEl = canvasRef.current;
        const video = webcamRef.current?.video as HTMLVideoElement | null;
        if (!canvasEl || !video) return;
        const ctx = canvasEl.getContext("2d");
        if (!ctx) return;

        const w = video.videoWidth || 640;
        const h = video.videoHeight || 480;
        if (canvasEl.width !== w) canvasEl.width = w;
        if (canvasEl.height !== h) canvasEl.height = h;

        ctx.save();
        ctx.clearRect(0, 0, w, h);

        const faces = results?.multiFaceLandmarks as Array<Array<{ x: number; y: number }>> | undefined;
        const hasFace = !!faces && faces.length > 0;
        setFaceDetected(hasFace);

        // Log landmarks if printFaceLandmarks is true
        if (printFaceLandmarks && faces) {
            console.log("Face Landmarks:", faces);
        }
        if (hasFace) {
            // Compute face bounding box
            const points = faces[0];
            lastPointsRef.current = points;
            // Emit landmarks for logs
            try {
                emitLandmarks({ points, width: w, height: h, timestamp: Date.now() });
            } catch {}
            let minX = w, minY = h, maxX = 0, maxY = 0;
            for (const lm of points) {
                const x = lm.x * w;
                const y = lm.y * h;
                if (x < minX) minX = x;
                if (y < minY) minY = y;
                if (x > maxX) maxX = x;
                if (y > maxY) maxY = y;
            }

            // Elliptical spotlight around the face (with some padding)
            const padX = (maxX - minX) * 0.25;
            const padY = (maxY - minY) * 0.35;
            const cx = (minX + maxX) / 2;
            const cy = (minY + maxY) / 2;
            const rx = Math.max(30, (maxX - minX) / 2 + padX);
            const ry = Math.max(40, (maxY - minY) / 2 + padY);

            // Draw guides only if enabled globally
            if (fa.showGuides) {
                // Prefer geometry from state if present
                const mask = fa.guides?.faceMask ?? { cx, cy, rx, ry };
                // 1) Darken outside the ellipse (inverted mask)
                ctx.save();
                ctx.fillStyle = "rgba(0,0,0,0.55)";
                ctx.fillRect(0, 0, w, h);
                ctx.globalCompositeOperation = "destination-out";
                ctx.beginPath();
                ctx.ellipse(mask.cx, mask.cy, mask.rx, mask.ry, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalCompositeOperation = "source-over";
                ctx.restore();

                // 2) Soft inner gradient inside the ellipse
                ctx.save();
                ctx.beginPath();
                ctx.ellipse(mask.cx, mask.cy, mask.rx, mask.ry, 0, 0, Math.PI * 2);
                ctx.clip();
                const hue = fa.guides?.animation?.hue ?? 190;
                const innerGrad = ctx.createRadialGradient(mask.cx, mask.cy, 0, mask.cx, mask.cy, Math.max(mask.rx, mask.ry));
                innerGrad.addColorStop(0, `hsla(${hue}deg, 100%, 50%, 0.10)`);
                innerGrad.addColorStop(1, `hsla(${hue}deg, 100%, 50%, 0.00)`);
                ctx.fillStyle = innerGrad;
                ctx.fillRect(mask.cx - mask.rx, mask.cy - mask.ry, mask.rx * 2, mask.ry * 2);
                ctx.restore();

                // 3) Glowing border
                ctx.save();
                ctx.strokeStyle = `hsl(${hue}deg 100% 60%)`;
                ctx.lineWidth = 3;
                ctx.shadowColor = `hsl(${hue}deg 100% 60% / 0.7)`;
                ctx.shadowBlur = 14;
                ctx.beginPath();
                ctx.ellipse(mask.cx, mask.cy, mask.rx, mask.ry, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            // 3.5) Blush guidance overlay only during 'blush' phase
            if (fa.showGuides && fa.phase === "blush" && fa.guides?.cheeks?.length) {
                const cheeks = fa.guides.cheeks;
                // Auto-detect skin tone and recommend color if enabled (optional demo)
                let finalBlushColor = blushColor;
                if (autoBlushColor) {
                    try {
                        const skinTone = estimateSkinTone(ctx, cheeks as any);
                        finalBlushColor = recommendBlushColor(skinTone);
                    } catch {}
                }
                drawBlush(
                    ctx,
                    cheeks as any,
                    finalBlushColor,
                    blushIntensity
                );
            }

            // 4) Minimal landmark dots only when guides are visible (to reduce distraction)
            if (fa.showGuides) {
                ctx.save();
                ctx.fillStyle = "rgba(255,255,255,0.65)";
                for (let i = 0; i < points.length; i += 8) {
                    const px = points[i].x * w;
                    const py = points[i].y * h;
                    ctx.beginPath();
                    ctx.arc(px, py, 1.3, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        }
        ctx.restore();
    }, [printFaceLandmarks, blushEnabled, blushIntensity, blushColor, autoBlushColor]);

    const startFaceDetection = () => {
        setIsDetecting(true);
        // setCapturedImage(null);
        setFaceDetected(false);
        // Do not auto-enable landmarks; initial phase should show only the mask
        setPrintFaceLandmarks(false);
    };

    // Removed explicit stop function; camera is stopped in cleanup below.

    
    const handleTakePicture = async () => {
        const video = webcamRef.current?.video as HTMLVideoElement | null;
        if (!video) return;
        // Freeze current frame for preview
        let img: string | undefined;
        try {
            const dataUrl = (webcamRef.current as any)?.getScreenshot?.() as string | undefined;
            if (dataUrl) { setCapturedImage(dataUrl); img = dataUrl; }
        } catch {}
        if (cameraRef.current) {
            try { await cameraRef.current.stop(); } catch {}
        }
        setIsDetecting(false);

        const pts = lastPointsRef.current;
        const w = video.videoWidth || 640;
        const h = video.videoHeight || 480;
        if (pts && pts.length) {
            try {
                const { shape: rawShape, metrics } = analyzeFaceShape(pts, w, h);
                let dominant = rawShape;
                try {
                    const ranking = rankShapesByMetrics(metrics);
                    if (ranking && ranking.length > 0) dominant = ranking[0].shape;
                } catch {}
                setFaceAnalysis({ shape: dominant, metrics, width: w, height: h, landmarks: pts.length, image: img });
                // Best-effort: persist latest photo in backend for debugging / future use
                if (img) {
                    try {
                        void fetch('/api/photo', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ image: img })
                        });
                    } catch {}
                }
                const face = getFaceEllipse(pts, w, h);
                const cheeks = getCheekEllipses(face);
                beginFaceAnalysis({
                    faceMask: { cx: face.cx, cy: face.cy, rx: face.rx, ry: face.ry, softness: 0.4 },
                    cheeks: cheeks.map((e: { cx: number; cy: number; rx: number; ry: number }) => ({ cx: e.cx, cy: e.cy, rx: e.rx, ry: e.ry })),
                    animation: { pulse: true, glow: true, hue: 190 },
                });
                try {
                    // Para evitar lecturas de un canvas con overlays, muestreamos desde la imagen capturada (dataURL)
                    if (img) {
                        const im = new Image();
                        im.crossOrigin = "anonymous";
                        const loadImage = () => new Promise<void>((resolve, reject) => {
                            im.onload = () => resolve();
                            im.onerror = () => reject();
                        });
                        im.src = img;
                        try { if ((im as any).decode) { await (im as any).decode(); } else { await loadImage(); } } catch { /* fallback silencioso */ }
                        const off = document.createElement('canvas');
                        off.width = w; off.height = h;
                        const octx = off.getContext('2d');
                        if (octx) {
                            octx.drawImage(im, 0, 0, w, h);
                            const tone = estimateSkinTone(octx as any, cheeks as any);
                            const group = classifySkinGroup(tone.l);
                            const under = classifyUndertone(tone.h, tone.s);
                            setFaceAnalysis({ skinTone: tone, skinGroup: group, undertone: under });
                            emitLog({ type: "skin_tone", text: `Skin ${group} / ${under}`, meta: { h: tone.h, s: tone.s, l: tone.l, conf: tone.confidence } });
                        }
                    }
                } catch {}
                emitLog({ type: "capture_saved", text: "Captura guardada", meta: { shape: dominant, width: w, height: h, landmarks: pts.length } });
            } catch {}
        }
    };

    const handleRetake = async () => {
        setCapturedImage(null);
        startFaceDetection();
        emitLog({ type: "retake", text: "Reiniciando captura" });
    };


useEffect(() => {
    if (!isDetecting || !webcamRef.current?.video) return;

    const faceMesh = new FaceMesh({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
    });

    faceMesh.setOptions({
        maxNumFaces: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
    });

    faceMesh.onResults(onResults);

    cameraRef.current = new cam.Camera(webcamRef.current.video!, {
        onFrame: async () => {
            const v = webcamRef.current!.video!;
            await faceMesh.send({ image: v });
        },
        width: 640,
        height: 480,
    });
    cameraRef.current.start();

    return () => {
        // Ensure cleanup is synchronous (do not return a Promise)
        if (cameraRef.current) {
            void cameraRef.current.stop();
        }
        // Close FaceMesh instance
        void faceMesh.close();
    };
}, [isDetecting, onResults]);




    return (
        <div className="relative w-full">
            <div className="relative w-full rounded-lg border border-neutral-800 bg-neutral-900/30 shadow-sm overflow-hidden">
                {/* aspect-ratio 4/3 using padding-bottom hack for broad support */}
                <div className="block w-full pb-[75%]" />

                <Webcam
                    ref={webcamRef}
                    audio={false}
                    screenshotFormat="image/jpeg"
                    videoConstraints={{ width: 640, height: 480, facingMode: "user" }}
                    onUserMedia={() => startFaceDetection()}
                    className={`absolute inset-0 w-full h-full object-cover ${capturedImage ? "hidden" : ""}`}
                />
                {capturedImage && (
                    <img src={capturedImage} alt="Captured" className="absolute inset-0 w-full h-full object-cover" />
                )}
                <canvas
                    ref={canvasRef}
                    width={640}
                    height={480}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Overlay UI */}
                <div className="absolute top-2 left-2 flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-neutral-900/70 border border-neutral-700 text-[11px] px-2 py-1 text-neutral-100">State: {fa.phase ?? "idle"}</span>
                    <span className="rounded-md bg-neutral-900/70 border border-neutral-700 text-[11px] px-2 py-1 text-neutral-100">Guides: {fa.showGuides ? "On" : "Off"}</span>
                    {fa.shape && (
                        <span className="rounded-md bg-neutral-900/70 border border-neutral-700 text-[11px] px-2 py-1 text-neutral-100">Shape: {fa.shape}</span>
                    )}
                </div>
                <div className="absolute bottom-2 left-2 bg-neutral-900/60 text-white px-2 py-1 rounded text-[11px] border border-neutral-700">
                    {capturedImage ? "Captured" : faceDetected ? "Face detected" : "No face"}
                </div>
                {/* Floating controls (outside canvas elements, but visually on card) */}
                <div className="absolute top-2 right-2 flex items-center gap-2">
                    {!capturedImage ? (
                        <button
                            type="button"
                            onClick={handleTakePicture}
                            disabled={!faceDetected}
                            className="inline-flex items-center gap-2 rounded-md border border-neutral-600 bg-neutral-900/70 px-2.5 py-1.5 text-xs text-neutral-100 hover:bg-neutral-800 disabled:opacity-50"
                        >
                            <Camera className="w-3.5 h-3.5" />
                            Take picture
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handleRetake}
                            className="inline-flex items-center gap-2 rounded-md border border-neutral-600 bg-neutral-900/70 px-2.5 py-1.5 text-xs text-neutral-100 hover:bg-neutral-800"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Retake
                        </button>
                    )}
                </div>
                {/* Controls are intentionally removed from canvas to follow POC rules (canvas is visual-only). */}

                {/* capture preview removed for POC */}
            </div>
            {/* External controls row removed to avoid duplication */}
        </div>
    );
};
export default FaceDetector;