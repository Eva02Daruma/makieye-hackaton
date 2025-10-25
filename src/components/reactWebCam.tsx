import Webcam from "react-webcam";
import { useEffect, useRef, useState, useCallback } from "react";
import * as cam from "@mediapipe/camera_utils";
import { FaceMesh } from "@mediapipe/face_mesh";
import { getFaceEllipse, getCheekEllipses } from "./makeupComps/faceAnalysis";
import { drawBlush } from "./makeupComps/faceBlush";
import { estimateSkinTone, recommendBlushColor } from "./makeupComps/toneAnalysis";
import { useAgent } from "agents/react";
import { emitLandmarks } from "../events/landmarks";



const FaceDetector = () => {
    const webcamRef = useRef<Webcam | null>(null); // Reference to the webcam
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [capturedImage, setCapturedImage] = useState<string | null>(null);
    const [faceDetected, setFaceDetected] = useState<boolean>(false);
    const [isDetecting, setIsDetecting] = useState<boolean>(false);
    const [printFaceLandmarks, setPrintFaceLandmarks] = useState<boolean>(false);
    const [blushEnabled, setBlushEnabled] = useState<boolean>(false);
    const [blushIntensity, setBlushIntensity] = useState<number>(0.6);
    const [blushColor, setBlushColor] = useState<{ h: number; s: number; l: number }>({ h: 350, s: 60, l: 70 });
    const [autoBlushColor, setAutoBlushColor] = useState<boolean>(false);
    const cameraRef = useRef<cam.Camera | null>(null);

    const agent = useAgent({
        agent: "chat",
        onStateUpdate: (state: any) => {
            if (state && typeof state === "object") {
                if ("blushEnabled" in state && state.blushEnabled !== undefined) {
                    setBlushEnabled(!!state.blushEnabled);
                }
                if ("blushIntensity" in state && state.blushIntensity !== undefined) {
                    const v = Number(state.blushIntensity);
                    if (!Number.isNaN(v)) setBlushIntensity(v);
                }
                if ("showLandmarks" in state && state.showLandmarks !== undefined) {
                    setPrintFaceLandmarks(!!state.showLandmarks);
                }
                if ("blushColor" in state && state.blushColor !== undefined) {
                    setBlushColor(state.blushColor);
                }
                if ("autoBlushColor" in state && state.autoBlushColor !== undefined) {
                    setAutoBlushColor(!!state.autoBlushColor);
                }
            }
        }
    });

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

            // 1) Darken outside the ellipse (inverted mask)
            ctx.save();
            ctx.fillStyle = "rgba(0,0,0,0.55)";
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = "destination-out";
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = "source-over";
            ctx.restore();

            // 2) Soft inner gradient inside the ellipse
            ctx.save();
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            ctx.clip();
            const innerGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
            innerGrad.addColorStop(0, "rgba(0,229,255,0.10)");
            innerGrad.addColorStop(1, "rgba(0,229,255,0.00)");
            ctx.fillStyle = innerGrad;
            ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
            ctx.restore();

            // 3) Glowing border
            ctx.save();
            ctx.strokeStyle = "#00e5ff";
            ctx.lineWidth = 3;
            ctx.shadowColor = "rgba(0,229,255,0.7)";
            ctx.shadowBlur = 14;
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // 3.5) Blush overlay on cheeks (optional)
            if (blushEnabled) {
                const faceEllipse = getFaceEllipse(points, w, h);
                const cheeks = getCheekEllipses(faceEllipse);
                
                // Auto-detect skin tone and recommend color if enabled
                let finalBlushColor = blushColor;
                if (autoBlushColor) {
                    const skinTone = estimateSkinTone(ctx, cheeks);
                    finalBlushColor = recommendBlushColor(skinTone);
                }
                
                drawBlush(ctx, cheeks, finalBlushColor, blushIntensity);
            }

            // 4) Minimal landmark dots (every Nth to reduce draw calls)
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
        ctx.restore();
    }, [printFaceLandmarks, blushEnabled, blushIntensity, blushColor, autoBlushColor]);

    const startFaceDetection = () => {
        setIsDetecting(true);
        setCapturedImage(null);
        setFaceDetected(false);
        // Do not auto-enable landmarks; initial phase should show only the mask
        setPrintFaceLandmarks(false);
    };

    const stopFaceDetection = () => {
        setIsDetecting(false);
        setFaceDetected(false);
    
        if (cameraRef.current) cameraRef.current.stop();
    };

    

    const captureImage = async () => {
    if (!webcamRef.current || !webcamRef.current.video) return;
    
    const video = webcamRef.current.video;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageDataURL = canvas.toDataURL("image/jpeg");
    setCapturedImage(imageDataURL);
    stopFaceDetection();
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
                    className="absolute inset-0 w-full h-full object-cover"
                />
                <canvas
                    ref={canvasRef}
                    width={640}
                    height={480}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Overlay UI */}
                <div className="absolute bottom-2 left-2 bg-neutral-900/60 text-white px-2 py-1 rounded text-[11px] border border-neutral-700">
                    {faceDetected ? "Face detected" : "No face"}
                </div>
                {/* Controls are intentionally removed from canvas to follow POC rules (canvas is visual-only). */}

                {capturedImage && (
                    <img
                        src={capturedImage}
                        alt="captured"
                        className="absolute bottom-2 right-2 w-24 h-18 object-cover border border-neutral-200"
                    />
                )}
            </div>
        </div>
    );
};
export default FaceDetector;