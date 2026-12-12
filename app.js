/**
 * Beden & FitGöz AI v2.0 - Akıllı Beden ve Postür Asistanı
 * TÜBİTAK 2204-B Projesi
 *
 * Modüller:
 * 1. Antropometrik Beden Ölçümü (Üst + Alt beden, bel/göğüs/kol tahmini, 3sn sabitleme ve gerçek güven skoru)
 * 2. Biyomekanik Postür Analizi (Omuz eğikliği, kalça simetrisi, baş/boyun hizası ve 0-100 Postür Skoru)
 */

// ==========================================
// 1. DOM ELEMANLARI
// ==========================================
const videoElement = document.getElementById('webcam');
const canvasElement = document.getElementById('output-canvas');
const canvasCtx = canvasElement.getContext('2d');
const emptyStage = document.getElementById('empty-stage');

const toggleCameraBtn = document.getElementById('toggle-camera-btn');
const btnIcon = document.getElementById('btn-icon');
const btnText = document.getElementById('btn-text');
const photoUploadInput = document.getElementById('photo-upload');
const cameraSelect = document.getElementById('camera-select');
const mirrorBtn = document.getElementById('mirror-btn');

const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const calibBadge = document.getElementById('calib-badge');
const fpsCounter = document.getElementById('fps-counter');

// Form Girdileri
const heightInput = document.getElementById('user-height');
const weightInput = document.getElementById('user-weight');
const genderSelect = document.getElementById('user-gender');
const postureContextSelect = document.getElementById('posture-context');
const postureAlertSelect = document.getElementById('posture-alert');

// Mod Sekmeleri ve Kontrolleri
const tabMeasure = document.getElementById('tab-measure');
const tabPosture = document.getElementById('tab-posture');
const measureControls = document.getElementById('measure-controls');
const postureControls = document.getElementById('posture-controls');

const captureMeasureBtn = document.getElementById('capture-measure-btn');
const captureBtnText = document.getElementById('capture-btn-text');
const countdownOverlay = document.getElementById('countdown-overlay');
const countdownNumber = document.getElementById('countdown-number');

// HUD & Overlays
const postureHud = document.getElementById('posture-hud');
const guidanceOverlay = document.getElementById('guidance-overlay');

// Beden Çıktıları
const recommendedSizeEl = document.getElementById('recommended-size');
const fitTypeEl = document.getElementById('fit-type');
const recommendedBottomSizeEl = document.getElementById('recommended-bottom-size');
const bottomFitTypeEl = document.getElementById('bottom-fit-type');
const measurementLockedBadge = document.getElementById('measurement-locked-badge');
const calibTierText = document.getElementById('calib-tier-text');
const confidenceBar = document.getElementById('confidence-bar');
const confidencePct = document.getElementById('confidence-pct');
const exportReportBtn = document.getElementById('export-report-btn');
const shoppingCategorySelect = document.getElementById('shopping-category');
const shoppingFitSelect = document.getElementById('shopping-fit');
const shoppingFabricSelect = document.getElementById('shopping-fabric');
const shoppingColorSelect = document.getElementById('shopping-color');
const shoppingStyleSelect = document.getElementById('shopping-style');
const shoppingPatternSelect = document.getElementById('shopping-pattern');
const shoppingKeywordInput = document.getElementById('shopping-keyword');
const googleShoppingBtn = document.getElementById('google-shopping-btn');

// Postür Çıktıları
const hudPostureScore = document.getElementById('hud-posture-score');
const hudShoulderTilt = document.getElementById('hud-shoulder-tilt');
const postureScorePill = document.getElementById('posture-score-pill');
const metricPosture = document.getElementById('metric-posture');
const metricShoulderTilt = document.getElementById('metric-shoulder-tilt');
const metricHeadAlign = document.getElementById('metric-head-align');
const metricHipTilt = document.getElementById('metric-hip-tilt');

// Biyometrik Metrikler
const metricShoulder = document.getElementById('metric-shoulder');
const metricChest = document.getElementById('metric-chest');
const metricWaist = document.getElementById('metric-waist');
const metricArmScale = document.getElementById('metric-arm-scale');

// Toast
const toastEl = document.getElementById('toast');

// ==========================================
// 2. UYGULAMA DURUMU (STATE)
// ==========================================
const STORAGE_PROFILE_KEY = 'fitgoz_profile_v2';

let currentMode = 'measure'; // 'measure' | 'posture'
let isCameraRunning = false;
let isMirrored = true;
let activeStream = null;
let rafId = null;
let isSendingFrame = false;
let latestLandmarks = null;
let latestPostureReport = null;
let lastVideoTime = -1;
let lastPoseTime = 0;

let lastFrameTime = performance.now();
let frameCount = 0;

// Tekil AudioContext (tarayıcı limiti aşımını önler)
let sharedAudioCtx = null;

// Ölçüm Yumuşatma ve Sabitleme
const SMOOTHING_WINDOW = 8;
let shoulderHistory = [];
let armHistory = [];
let isMeasurementLocked = false;
let isCapturingMeasurement = false;
let captureBuffer = [];
let lastMeasurementReport = null;

// Postür Uyarı Sayacı
let badPostureStartTime = null;
let lastPostureBeepTime = 0;

// ==========================================
// 3. YARDIMCI ARAÇLAR (SES, MATEMATİK, TOAST)
// ==========================================
function showToast(message, durationMs = 2600) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
        toastEl.classList.add('hidden');
    }, durationMs);
}

function playTone(freq = 660, duration = 0.12) {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        if (!sharedAudioCtx) {
            sharedAudioCtx = new AudioCtx();
        }
        if (sharedAudioCtx.state === 'suspended') {
            sharedAudioCtx.resume();
        }
        const osc = sharedAudioCtx.createOscillator();
        const gain = sharedAudioCtx.createGain();
        osc.connect(gain);
        gain.connect(sharedAudioCtx.destination);
        osc.frequency.setValueAtTime(freq, sharedAudioCtx.currentTime);
        osc.type = 'sine';
        gain.gain.setValueAtTime(0.11, sharedAudioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, sharedAudioCtx.currentTime + duration);
        osc.start();
        osc.stop(sharedAudioCtx.currentTime + duration);
    } catch {
        // Ses izni yoksa sessiz devam et
    }
}

function getPixelDistance(p1, p2, width, height) {
    const dx = (p2.x - p1.x) * width;
    const dy = (p2.y - p1.y) * height;
    return Math.sqrt(dx * dx + dy * dy);
}

function pushAndAverage(arr, val, maxLen = SMOOTHING_WINDOW) {
    arr.push(val);
    if (arr.length > maxLen) arr.shift();
    return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function getStdDev(arr) {
    if (arr.length < 2) return 0;
    const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
    const variance = arr.reduce((sum, v) => sum + (v - mean) ** 2, 0) / arr.length;
    return Math.sqrt(variance);
}

function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

// ==========================================
// 4. PROFİL YÖNETİMİ (LOCALSTORAGE)
// ==========================================
function saveProfile() {
    const profile = {
        height: heightInput.value,
        weight: weightInput.value,
        gender: genderSelect.value
    };
    try {
        localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {
        // Storage dolu veya kapalıysa sessiz devam et
    }
}

function loadProfile() {
    try {
        const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
        if (!raw) return;
        const p = JSON.parse(raw);
        if (p.height) heightInput.value = p.height;
        if (p.weight) weightInput.value = p.weight;
        if (p.gender) genderSelect.value = p.gender;
    } catch {
        // Geçersiz JSON varsa varsayılanlarla devam et
    }
}

[heightInput, weightInput, genderSelect].forEach(el => {
    el.addEventListener('input', saveProfile);
    el.addEventListener('change', saveProfile);
});

// ==========================================
// 6. MEDIAPIPE POSE SONUÇ İŞLEME
// ==========================================
function syncCanvasResolution(image) {
    const imgW = image.videoWidth || image.naturalWidth || image.width || 640;
    const imgH = image.videoHeight || image.naturalHeight || image.height || 480;
    if (canvasElement.width !== imgW || canvasElement.height !== imgH) {
        canvasElement.width = imgW;
        canvasElement.height = imgH;
    }
    return { canvasW: imgW, canvasH: imgH };
}

function renderStageFrame(image, landmarks, postureReport) {
    emptyStage.classList.add('hidden');
    const { canvasW, canvasH } = syncCanvasResolution(image);

    canvasCtx.save();
    canvasCtx.drawImage(image, 0, 0, canvasW, canvasH);
    if (landmarks) {
        drawSkeleton(landmarks, postureReport);
    }
    canvasCtx.restore();
}

function updateFpsDisplay(now) {
    frameCount++;
    if (now - lastFrameTime >= 1000) {
        const fps = Math.round((frameCount * 1000) / (now - lastFrameTime));
        fpsCounter.textContent = `FPS: ${fps}`;
        frameCount = 0;
        lastFrameTime = now;
    }
}

function onResults(results) {
    const { canvasW, canvasH } = syncCanvasResolution(results.image);

    if (results.poseLandmarks) {
        const lm = results.poseLandmarks;
        const postureReport = processPostureAnalysis(lm, canvasW, canvasH);

        latestLandmarks = lm;
        latestPostureReport = postureReport;

        processBodyMeasurements(lm, canvasW, canvasH, postureReport);
    } else {
        latestLandmarks = null;
        latestPostureReport = null;
        statusDot.className = 'dot';
        statusText.textContent = 'Kamera karşısında insan silüeti aranıyor...';
        calibBadge.textContent = 'Kalibrasyon: Bekleniyor';
        calibBadge.className = 'calib-pill';
    }

    // Statik fotoğraf analizinde sonucu doğrudan çiz; canlı kamerada çizim rAF döngüsünde akıcı yapılır
    if (!isCameraRunning) {
        renderStageFrame(results.image, latestLandmarks, latestPostureReport);
    }
}

// ==========================================
// 7. POSTÜR & SİMETRİ ANALİZİ
// ==========================================
function processPostureAnalysis(lm, canvasW, canvasH) {
    const nose = lm[0];
    const leftShoulder = lm[11];
    const rightShoulder = lm[12];
    const leftHip = lm[23];
    const rightHip = lm[24];

    const shouldersOk = leftShoulder.visibility > 0.5 && rightShoulder.visibility > 0.5;
    if (!shouldersOk) {
        metricPosture.textContent = 'Omuzlar Görünmüyor';
        metricShoulderTilt.textContent = '--°';
        metricHeadAlign.textContent = '--';
        metricHipTilt.textContent = '--°';
        hudPostureScore.textContent = '--';
        hudShoulderTilt.textContent = '--°';
        return { score: null, shoulderTiltDeg: 0, hipTiltDeg: 0, isBalanced: true };
    }

    // Omuz eğikliği açısı (yatay eksene göre derece)
    const sDx = Math.abs(rightShoulder.x - leftShoulder.x) * canvasW;
    const sDy = (leftShoulder.y - rightShoulder.y) * canvasH;
    const shoulderTiltDeg = Math.abs(Math.atan2(sDy, Math.max(sDx, 1)) * (180 / Math.PI));

    // Kalça simetrisi (varsa)
    let hipTiltDeg = 0;
    const hipsOk = leftHip.visibility > 0.45 && rightHip.visibility > 0.45;
    if (hipsOk && postureContextSelect.value === 'standing') {
        const hDx = Math.abs(rightHip.x - leftHip.x) * canvasW;
        const hDy = (leftHip.y - rightHip.y) * canvasH;
        hipTiltDeg = Math.abs(Math.atan2(hDy, Math.max(hDx, 1)) * (180 / Math.PI));
    }

    // Baş / Boyun hizası (burun omuz ortasına göre yatay kayma oranı)
    const midShoulderX = (leftShoulder.x + rightShoulder.x) / 2;
    const shoulderWidthNorm = Math.max(Math.abs(rightShoulder.x - leftShoulder.x), 0.05);
    const headOffsetRatio = nose.visibility > 0.5
        ? Math.abs(nose.x - midShoulderX) / shoulderWidthNorm
        : 0;

    // 0-100 Postür Skoru
    let score = 100;
    score -= Math.min(45, shoulderTiltDeg * 4.5);
    score -= Math.min(25, hipTiltDeg * 3.5);
    score -= Math.min(30, Math.max(0, headOffsetRatio - 0.08) * 90);
    score = Math.round(clamp(score, 15, 100));

    // Metinsel durumlar
    let headText = 'Merkezde (Dik)';
    if (headOffsetRatio > 0.22) {
        headText = nose.x < midShoulderX ? 'Sola Eğik' : 'Sağa Eğik';
    } else if (headOffsetRatio > 0.13) {
        headText = 'Hafif Kayma';
    }

    let postureLabel = 'Mükemmel Duruş';
    let badgeClass = 'posture-score-badge';
    if (score < 65) {
        postureLabel = 'Belirgin Duruş Eğikliği';
        badgeClass = 'posture-score-badge bad';
    } else if (score < 84) {
        postureLabel = 'Hafif Asimetri';
        badgeClass = 'posture-score-badge warn';
    }

    // UI Güncelle
    metricPosture.textContent = postureLabel;
    metricShoulderTilt.textContent = `${shoulderTiltDeg.toFixed(1)}°`;
    metricHeadAlign.textContent = headText;
    metricHipTilt.textContent = hipsOk ? `${hipTiltDeg.toFixed(1)}°` : 'Görünmüyor';

    postureScorePill.textContent = `Skor: ${score}/100`;
    postureScorePill.className = badgeClass;

    hudPostureScore.textContent = `${score}`;
    hudShoulderTilt.textContent = `${shoulderTiltDeg.toFixed(1)}°`;

    // Postür modunda sürekli eğiklik sesli uyarısı
    if (currentMode === 'posture' && postureAlertSelect.value === 'on') {
        const nowMs = Date.now();
        if (score < 72) {
            if (!badPostureStartTime) badPostureStartTime = nowMs;
            if (nowMs - badPostureStartTime > 3000 && nowMs - lastPostureBeepTime > 4500) {
                playTone(380, 0.18);
                lastPostureBeepTime = nowMs;
            }
        } else {
            badPostureStartTime = null;
        }
    }

    if (currentMode === 'posture') {
        statusDot.className = score >= 75 ? 'dot active' : 'dot warning';
        statusText.textContent = `Postür Analizi Aktif — Duruş Skoru: ${score}/100 (${postureLabel})`;
    }

    return {
        score,
        shoulderTiltDeg,
        hipTiltDeg,
        isBalanced: score >= 78
    };
}

// ==========================================
// 8. ANTROPOMETRİK BEDEN ÖLÇÜMÜ
// ==========================================
function getSizeIndexFromValue(val, thresholds) {
    // thresholds: [xsMax, sMax, mMax, lMax, xlMax]
    for (let i = 0; i < thresholds.length; i++) {
        if (val < thresholds[i]) return i;
    }
    return thresholds.length;
}

function determineClothingSizes(shoulderCm, chestCm, waistCm, isFemale) {
    const sizeLabels = [
        { code: 'XS', fit: 'Extra Small (Dar)' },
        { code: 'S', fit: 'Small (Slim Fit)' },
        { code: 'M', fit: 'Medium (Standart)' },
        { code: 'L', fit: 'Large (Rahat Kalıp)' },
        { code: 'XL', fit: 'Extra Large (Geniş)' },
        { code: 'XXL', fit: '2XL (Oversize)' }
    ];

    // Giysi omuz ve göğüs eşikleri (TR/EU standartları)
    const shoulderLimits = isFemale
        ? [36.5, 39.0, 42.0, 45.0, 48.0]
        : [40.0, 42.5, 45.5, 48.5, 51.5];

    const chestLimits = isFemale
        ? [83, 90, 96, 103, 111]
        : [89, 96, 102, 108, 116];

    const shoulderIdx = getSizeIndexFromValue(shoulderCm, shoulderLimits);
    const chestIdx = getSizeIndexFromValue(chestCm, chestLimits);
    const combinedIdx = clamp(Math.round(shoulderIdx * 0.45 + chestIdx * 0.55), 0, sizeLabels.length - 1);

    const topSize = sizeLabels[combinedIdx].code;
    const topFit = sizeLabels[combinedIdx].fit;

    // Alt Beden (Pantolon İnç & Harf - cinsiyete göre ayrılmış bel eşikleri)
    const waistInches = Math.round(waistCm / 2.54);
    const clampedW = clamp(waistInches, 25, 44);
    const waistLimits = isFemale
        ? [66, 72, 78, 86]
        : [75, 81, 88, 95];
    const bottomLetters = ['XS', 'S', 'M', 'L', 'XL'];
    const bottomLetter = bottomLetters[getSizeIndexFromValue(waistCm, waistLimits)];

    return {
        topIdx: combinedIdx,
        topSize,
        topFit,
        bottomW: clampedW,
        bottomSize: `W${clampedW}`,
        bottomLetter,
        bottomFit: `${bottomLetter} Kalıp (~${Math.round(waistCm)} cm bel)`
    };
}

function applyTrainedCameraAdjustment(baseSizes, { heightCm, weightKg, gender, shoulderCm, chestCm, waistCm }) {
    const samples = getTrainSamples().filter(s => s.gender === gender);
    if (samples.length === 0) {
        return { ...baseSizes, baseTopIdx: baseSizes.topIdx, baseBottomW: baseSizes.bottomW, isTrainedAdjusted: false };
    }

    let totalWeight = 0;
    let weightedResTop = 0;
    let weightedResBottom = 0;

    samples.forEach(s => {
        let d2;
        if (s.shoulderCm && s.chestCm && s.waistCm) {
            d2 = ((shoulderCm - s.shoulderCm) / 4.5) ** 2 +
                 ((chestCm - s.chestCm) / 9) ** 2 +
                 ((waistCm - s.waistCm) / 9) ** 2 +
                 ((heightCm - s.height) / 18) ** 2;
        } else {
            d2 = ((heightCm - s.height) / 14) ** 2 + ((weightKg - s.weight) / 9) ** 2;
        }
        const k = Math.exp(-d2 / 2);
        const refBaseTop = typeof s.baseTopIdx === 'number' ? s.baseTopIdx : s.baseTopScore;
        totalWeight += k;
        weightedResTop += k * (s.actualTopIdx - refBaseTop);
        weightedResBottom += k * (s.actualBottomW - s.baseBottomW);
    });

    if (totalWeight <= 0.08) {
        return { ...baseSizes, baseTopIdx: baseSizes.topIdx, baseBottomW: baseSizes.bottomW, isTrainedAdjusted: false };
    }

    const alpha = totalWeight / (totalWeight + 0.55);
    const adjTopIdx = clamp(Math.round(baseSizes.topIdx + alpha * (weightedResTop / totalWeight)), 0, 5);
    const adjBottomW = clamp(Math.round(baseSizes.bottomW + alpha * (weightedResBottom / totalWeight)), 25, 44);
    const topInfo = TOP_SIZE_CATALOG[adjTopIdx];

    return {
        ...baseSizes,
        topIdx: adjTopIdx,
        topSize: topInfo.code,
        topFit: topInfo.fit,
        bottomW: adjBottomW,
        bottomSize: `W${adjBottomW}`,
        bottomFit: `${baseSizes.bottomLetter} Kalıp (~${Math.round(waistCm)} cm bel)`,
        baseTopIdx: baseSizes.topIdx,
        baseBottomW: baseSizes.bottomW,
        isTrainedAdjusted: true
    };
}

let hasUserEditedCamTrainSelect = false;

function applyMeasurementOutputs(m) {
    recommendedSizeEl.textContent = m.topSize;
    fitTypeEl.textContent = m.topFit;
    recommendedBottomSizeEl.textContent = m.bottomSize;
    bottomFitTypeEl.textContent = m.bottomFit;

    calibTierText.textContent = m.isTrainedAdjusted ? `${m.tierLabel} • 🧠 Öğrenilmiş` : m.tierLabel;
    confidencePct.textContent = `%${m.confidence}`;
    confidenceBar.style.width = `${m.confidence}%`;

    metricShoulder.textContent = `${m.shoulderCm.toFixed(1)} cm`;
    metricChest.textContent = `${m.chestCm} cm`;
    metricWaist.textContent = `${m.waistCm} cm`;
    metricArmScale.textContent = m.armCm ? `${m.armCm} cm | ${m.mmPerPx.toFixed(2)} mm/px` : `-- cm | ${m.mmPerPx.toFixed(2)} mm/px`;

    calibBadge.textContent = m.isTrainedAdjusted ? `Kalibrasyon: ${m.tierLabel} (Eğitilmiş)` : `Kalibrasyon: ${m.tierLabel}`;
    calibBadge.className = `calib-pill ${m.confidence >= 82 ? 'good' : 'medium'}`;

    lastMeasurementReport = m;
    exportReportBtn.disabled = false;
    googleShoppingBtn.disabled = false;
    cameraTrainBtn.disabled = false;

    if (!hasUserEditedCamTrainSelect && typeof m.topIdx === 'number') {
        camActualTopSelect.value = String(m.topIdx);
        const bottomOpts = Array.from(camActualBottomSelect.options).map(o => parseInt(o.value, 10));
        const closestW = bottomOpts.reduce((prev, curr) =>
            Math.abs(curr - m.bottomW) < Math.abs(prev - m.bottomW) ? curr : prev
        );
        camActualBottomSelect.value = String(closestW);
    }
}

function processBodyMeasurements(lm, canvasW, canvasH, postureReport) {
    const nose = lm[0];
    const leftShoulder = lm[11];
    const rightShoulder = lm[12];
    const leftElbow = lm[13];
    const leftWrist = lm[15];
    const rightElbow = lm[14];
    const rightWrist = lm[16];
    const leftHip = lm[23];
    const rightHip = lm[24];
    const leftAnkle = lm[27];
    const rightAnkle = lm[28];

    const shouldersVisible = leftShoulder.visibility > 0.5 && rightShoulder.visibility > 0.5;
    if (!shouldersVisible || nose.visibility <= 0.4) {
        captureMeasureBtn.disabled = !isCameraRunning;
        return;
    }

    if (currentMode === 'measure') {
        statusDot.className = 'dot active';
        statusText.textContent = isMeasurementLocked
            ? 'Ölçüm sabitlendi! Yeniden ölçmek için "Ölçümü Sıfırla/Yenile" butonunu kullanın.'
            : 'Vücut tespit edildi. Canlı beden kalibrasyonu aktif.';
    }

    captureMeasureBtn.disabled = false;
    if (isMeasurementLocked) return;

    const rawShoulderPx = getPixelDistance(leftShoulder, rightShoulder, canvasW, canvasH);
    const anklesVisible = leftAnkle.visibility > 0.45 && rightAnkle.visibility > 0.45;
    const hipsVisible = leftHip.visibility > 0.45 && rightHip.visibility > 0.45;

    let estimatedHeightPx = 0;
    let tierLabel = 'Üst Gövde';
    let tierBaseConfidence = 62;

    if (anklesVisible) {
        const midAnkle = {
            x: (leftAnkle.x + rightAnkle.x) / 2,
            y: (leftAnkle.y + rightAnkle.y) / 2
        };
        // Burun (~0.93H) ile ayak bileği (~0.045H) arası ~0.885H
        estimatedHeightPx = getPixelDistance(nose, midAnkle, canvasW, canvasH) / 0.885;
        tierLabel = 'Tam Vücut';
        tierBaseConfidence = 93;
    } else if (hipsVisible) {
        const midHip = {
            x: (leftHip.x + rightHip.x) / 2,
            y: (leftHip.y + rightHip.y) / 2
        };
        // Burun (~0.93H) ile kalça eklemi (~0.525H) arası ~0.405H
        estimatedHeightPx = getPixelDistance(nose, midHip, canvasW, canvasH) / 0.405;
        tierLabel = 'Yarım Vücut';
        tierBaseConfidence = 79;
    } else {
        // Üst gövde modunda burun-omuz ortası (~0.115H) ile omuz oranını harmanla
        const midShoulder = {
            x: (leftShoulder.x + rightShoulder.x) / 2,
            y: (leftShoulder.y + rightShoulder.y) / 2
        };
        const noseToShoulderPx = getPixelDistance(nose, midShoulder, canvasW, canvasH);
        const hFromHeadTorso = clamp(noseToShoulderPx / 0.115, rawShoulderPx * 3.7, rawShoulderPx * 4.85);
        estimatedHeightPx = 0.55 * hFromHeadTorso + 0.45 * (rawShoulderPx * 4.35);
    }

    if (estimatedHeightPx < 40) return;

    const userHeightCm = clamp(parseFloat(heightInput.value) || 175, 100, 230);
    const userWeightKg = clamp(parseFloat(weightInput.value) || 68, 25, 220);
    const isFemale = genderSelect.value === 'kadin';

    const cmPerPixel = userHeightCm / estimatedHeightPx;
    const bmi = userWeightKg / ((userHeightCm / 100) ** 2);

    // MediaPipe 11-12 eklem merkezleri arasındaki mesafe, dış omuz (giysi dikişi) genişliğinden ~%13 daha dardır
    const jointShoulderCm = pushAndAverage(shoulderHistory, rawShoulderPx * cmPerPixel);
    const shoulderBmiAdj = clamp((bmi - 22) * 0.25, -1.5, 3.5);
    const shoulderCm = jointShoulderCm * 1.13 + shoulderBmiAdj;

    // Kol uzunluğu (daha görünür olan kolu seç)
    let armCm = null;
    const leftArmVis = (leftShoulder.visibility + leftElbow.visibility + leftWrist.visibility) / 3;
    const rightArmVis = (rightShoulder.visibility + rightElbow.visibility + rightWrist.visibility) / 3;
    if (Math.max(leftArmVis, rightArmVis) > 0.55) {
        const s = leftArmVis >= rightArmVis ? leftShoulder : rightShoulder;
        const e = leftArmVis >= rightArmVis ? leftElbow : rightElbow;
        const w = leftArmVis >= rightArmVis ? leftWrist : rightWrist;
        const armPx = getPixelDistance(s, e, canvasW, canvasH) + getPixelDistance(e, w, canvasW, canvasH);
        armCm = Math.round(pushAndAverage(armHistory, armPx * cmPerPixel) * 10) / 10;
    }

    // VKİ tabanlı düzeltme ile göğüs & bel tahmini
    const bmiChestAdj = clamp((bmi - 22) * 1.45, -8, 22);
    const bmiWaistAdj = clamp((bmi - 21.5) * 1.65, -7, 26);

    const chestCm = Math.round(shoulderCm * (isFemale ? 2.24 : 2.18) + bmiChestAdj);

    let waistCm;
    const baseWaistFromChest = chestCm * (isFemale ? 0.79 : 0.84);
    if (hipsVisible) {
        // MediaPipe 23-24 kalça eklem merkezleridir; dış kalça/bel çevresi için antropometrik ölçekleme
        const hipJointCm = getPixelDistance(leftHip, rightHip, canvasW, canvasH) * cmPerPixel;
        const waistFromHip = hipJointCm * (isFemale ? 3.65 : 3.85);
        waistCm = Math.round(0.65 * baseWaistFromChest + 0.35 * waistFromHip + bmiWaistAdj);
    } else {
        waistCm = Math.round(baseWaistFromChest + bmiWaistAdj);
    }

    // Gerçekçi güven skoru: kalibrasyon seviyesi + duruş + ölçüm kararlılığı
    const stabilityPenalty = Math.min(12, getStdDev(shoulderHistory) * 3.5);
    const posturePenalty = postureReport && postureReport.score ? Math.max(0, (85 - postureReport.score) * 0.25) : 0;
    const confidence = Math.round(clamp(tierBaseConfidence - stabilityPenalty - posturePenalty, 45, 98));

    const baseSizes = determineClothingSizes(shoulderCm, chestCm, waistCm, isFemale);
    const sizes = applyTrainedCameraAdjustment(baseSizes, {
        heightCm: userHeightCm,
        weightKg: userWeightKg,
        gender: genderSelect.value,
        shoulderCm,
        chestCm,
        waistCm
    });

    const measurementObj = {
        ...sizes,
        heightCm: userHeightCm,
        weightKg: userWeightKg,
        gender: genderSelect.value,
        shoulderCm,
        chestCm,
        waistCm,
        armCm,
        mmPerPx: cmPerPixel * 10,
        tierLabel,
        confidence
    };

    if (isCapturingMeasurement) {
        captureBuffer.push(measurementObj);
    }

    applyMeasurementOutputs(measurementObj);
}

// 3 Saniye Geri Sayımlı Ölçüm Sabitleme
captureMeasureBtn.addEventListener('click', () => {
    if (isMeasurementLocked) {
        isMeasurementLocked = false;
        measurementLockedBadge.classList.add('hidden');
        captureBtnText.textContent = '3sn Geri Sayımla Ölçümü Sabitle';
        showToast('Ölçüm kilidi açıldı, canlı tarama sürüyor.');
        return;
    }

    if (isCapturingMeasurement) return;
    isCapturingMeasurement = true;
    captureBuffer = [];
    countdownOverlay.classList.remove('hidden');

    let remaining = 3;
    countdownNumber.textContent = String(remaining);
    playTone(520, 0.08);

    const interval = setInterval(() => {
        remaining--;
        if (remaining > 0) {
            countdownNumber.textContent = String(remaining);
            playTone(520, 0.08);
        } else {
            clearInterval(interval);
            countdownOverlay.classList.add('hidden');
            isCapturingMeasurement = false;

            if (captureBuffer.length > 0) {
                const avgShoulder = captureBuffer.reduce((s, x) => s + x.shoulderCm, 0) / captureBuffer.length;
                const avgChest = Math.round(captureBuffer.reduce((s, x) => s + x.chestCm, 0) / captureBuffer.length);
                const avgWaist = Math.round(captureBuffer.reduce((s, x) => s + x.waistCm, 0) / captureBuffer.length);
                const last = captureBuffer[captureBuffer.length - 1];
                const isFemale = genderSelect.value === 'kadin';
                const baseFinalSizes = determineClothingSizes(avgShoulder, avgChest, avgWaist, isFemale);
                const finalSizes = applyTrainedCameraAdjustment(baseFinalSizes, {
                    heightCm: last.heightCm || 175,
                    weightKg: last.weightKg || 68,
                    gender: genderSelect.value,
                    shoulderCm: avgShoulder,
                    chestCm: avgChest,
                    waistCm: avgWaist
                });

                applyMeasurementOutputs({
                    ...last,
                    ...finalSizes,
                    shoulderCm: avgShoulder,
                    chestCm: avgChest,
                    waistCm: avgWaist,
                    confidence: Math.min(99, last.confidence + 3)
                });

                isMeasurementLocked = true;
                measurementLockedBadge.classList.remove('hidden');
                captureBtnText.textContent = 'Kilidi Aç / Yeniden Ölç';
                logCarbonSaving(
                    `🔒 Sabitlenmiş Kamera Ölçümü (${finalSizes.topSize} / ${finalSizes.bottomSize})`,
                    0.25,
                    `%${Math.min(99, last.confidence + 3)} kalibrasyon güveni`,
                    0
                );
                playTone(880, 0.18);
                showToast('Ölçümler başarıyla sabitlendi!');
            } else {
                showToast('Vücut tespit edilemedi, lütfen kadraja girin.');
            }
        }
    }, 1000);
});

// Ölçüm Raporunu Panoya Kopyala
exportReportBtn.addEventListener('click', async () => {
    if (!lastMeasurementReport) return;
    const m = lastMeasurementReport;
    const text = [
        '=== Beden & FitGöz AI — Biyometrik Ölçüm Raporu ===',
        `Üst Giyim Önerisi: ${m.topSize} (${m.topFit})`,
        `Alt Giyim Önerisi: ${m.bottomSize} (${m.bottomFit})`,
        `Omuz Genişliği: ${m.shoulderCm.toFixed(1)} cm`,
        `Tahmini Göğüs Çevresi: ${m.chestCm} cm`,
        `Tahmini Bel Çevresi: ${m.waistCm} cm`,
        `Kol Uzunluğu: ${m.armCm ? m.armCm + ' cm' : 'Belirlenemedi'}`,
        `Kalibrasyon: ${m.tierLabel} (%${m.confidence} güven)`
    ].join('\n');

    try {
        await navigator.clipboard.writeText(text);
        showToast('Ölçüm raporu panoya kopyalandı!');
    } catch {
        showToast('Pano izni alınamadı.');
    }
});

// Ölçüme Göre Google Alışveriş Filtreleme
function openGoogleShoppingFilter() {
    if (!lastMeasurementReport) {
        showToast('Önce kamera veya fotoğraf ile beden ölçümü yapın.');
        return;
    }

    const m = lastMeasurementReport;
    const selectedOpt = shoppingCategorySelect.options[shoppingCategorySelect.selectedIndex];
    const category = selectedOpt.value;
    const sizeType = selectedOpt.dataset.sizeType || 'top';
    const genderTerm = genderSelect.value === 'kadin' ? 'kadın' : 'erkek';

    let sizeTerm = `${m.topSize} beden`;
    if (sizeType === 'bottom-inch') {
        sizeTerm = `${m.bottomSize} beden`;
    } else if (sizeType === 'bottom-letter') {
        sizeTerm = `${m.bottomLetter || m.topSize} beden`;
    }

    const fitTerm = shoppingFitSelect.value;
    const fabricTerm = shoppingFabricSelect.value;
    const colorTerm = shoppingColorSelect.value;
    const styleTerm = shoppingStyleSelect.value;
    const patternTerm = shoppingPatternSelect.value;
    const extraKeyword = shoppingKeywordInput.value.trim();

    const queryParts = [genderTerm, colorTerm, fabricTerm, patternTerm, styleTerm, category, sizeTerm, fitTerm, extraKeyword]
        .filter(Boolean);

    const query = queryParts.join(' ');
    const url = `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(query)}`;
    window.open(url, '_blank', 'noopener,noreferrer');

    const co2Saved = Number((1.20 * (m.confidence / 100)).toFixed(2));
    logCarbonSaving(
        `🛒 ${category} (${sizeTerm.trim()})`,
        co2Saved,
        `%${m.confidence} güvenle doğru beden araması`,
        1
    );
    showToast(`Google Alışveriş'te aranıyor (+${co2Saved.toFixed(2)} kg CO₂ tasarrufu)`);
}

googleShoppingBtn.addEventListener('click', openGoogleShoppingFilter);
shoppingKeywordInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !googleShoppingBtn.disabled) {
        openGoogleShoppingFilter();
    }
});

// ==========================================
// 9. İSKELET ÇİZİMİ
// ==========================================
function drawSkeleton(landmarks, postureReport) {
    const w = canvasElement.width;
    const h = canvasElement.height;

    const connections = [
        [11, 12], [11, 23], [12, 24], [23, 24],
        [11, 13], [13, 15], [12, 14], [14, 16],
        [23, 25], [25, 27], [24, 26], [26, 28]
    ];

    let strokeColor = 'rgba(56, 189, 248, 0.8)';
    if (currentMode === 'posture' && postureReport) {
        strokeColor = postureReport.isBalanced ? 'rgba(16, 185, 129, 0.88)' : 'rgba(245, 158, 11, 0.9)';
    }

    canvasCtx.lineWidth = 3;
    canvasCtx.strokeStyle = strokeColor;
    canvasCtx.beginPath();
    connections.forEach(([i, j]) => {
        const p1 = landmarks[i];
        const p2 = landmarks[j];
        if (p1 && p2 && p1.visibility > 0.4 && p2.visibility > 0.4) {
            canvasCtx.moveTo(p1.x * w, p1.y * h);
            canvasCtx.lineTo(p2.x * w, p2.y * h);
        }
    });
    canvasCtx.stroke();

    // Ana eklem noktaları (tek çizim çağrısı ile yüksek FPS)
    const jointColor = currentMode === 'posture' && postureReport && !postureReport.isBalanced ? '#f59e0b' : '#22c55e';
    canvasCtx.fillStyle = jointColor;
    canvasCtx.lineWidth = 2;
    canvasCtx.strokeStyle = '#ffffff';
    canvasCtx.beginPath();
    [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach(idx => {
        const p = landmarks[idx];
        if (p && p.visibility > 0.4) {
            const x = p.x * w;
            const y = p.y * h;
            const r = idx === 0 ? 5 : 6;
            canvasCtx.moveTo(x + r, y);
            canvasCtx.arc(x, y, r, 0, 2 * Math.PI);
        }
    });
    canvasCtx.fill();
    canvasCtx.stroke();
}

// ==========================================
// 11. MEDIAPIPE POSE & KAMERA / FOTOĞRAF YÖNETİMİ
// ==========================================
let pose = null;

function initPoseModel() {
    if (typeof Pose === 'undefined') {
        statusDot.className = 'dot warning';
        statusText.textContent = 'MediaPipe kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.';
        return null;
    }

    const instance = new Pose({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`
    });

    instance.setOptions({
        modelComplexity: 0,
        smoothLandmarks: true,
        enableSegmentation: false,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.55
    });

    instance.onResults(onResults);
    return instance;
}

pose = initPoseModel();

async function refreshCameraDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter(d => d.kind === 'videoinput');
        const prevValue = cameraSelect.value;

        cameraSelect.innerHTML = '';
        if (videoInputs.length === 0) {
            cameraSelect.innerHTML = '<option value="">Kamera bulunamadı</option>';
            return;
        }
        videoInputs.forEach((dev, idx) => {
            const opt = document.createElement('option');
            opt.value = dev.deviceId;
            opt.textContent = dev.label || `Kamera ${idx + 1}`;
            cameraSelect.appendChild(opt);
        });
        if (prevValue && videoInputs.some(d => d.deviceId === prevValue)) {
            cameraSelect.value = prevValue;
        }
    } catch {
        // İzin verilmeden önce cihaz etiketleri gizli olabilir
    }
}

function stopCamera() {
    if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
    if (activeStream) {
        activeStream.getTracks().forEach(t => t.stop());
        activeStream = null;
    }
    videoElement.srcObject = null;
    isCameraRunning = false;
    latestLandmarks = null;
    latestPostureReport = null;
    lastVideoTime = -1;

    btnIcon.textContent = '📷';
    btnText.textContent = 'Kamerayı Başlat';
    toggleCameraBtn.className = 'btn btn-primary';
    statusDot.className = 'dot';
    statusText.textContent = 'Kamera durduruldu.';
    fpsCounter.textContent = 'FPS: 0';
}

function processCameraLoop() {
    if (!isCameraRunning) return;

    const now = performance.now();
    if (videoElement.readyState >= 2) {
        // Görüntüyü AI sonucunu beklemeden tam FPS (30-60 Hz) ile akıcı çiz
        renderStageFrame(videoElement, latestLandmarks, latestPostureReport);
        updateFpsDisplay(now);

        // Pose çıkarımını arka planda ~24 FPS üst sınırıyla ve yeni kare geldiğinde çalıştır
        if (pose && !isSendingFrame && videoElement.currentTime !== lastVideoTime && (now - lastPoseTime >= 40)) {
            lastVideoTime = videoElement.currentTime;
            lastPoseTime = now;
            isSendingFrame = true;
            pose.send({ image: videoElement })
                .catch(err => console.error('Pose frame hatası:', err))
                .finally(() => {
                    isSendingFrame = false;
                });
        }
    }
    rafId = requestAnimationFrame(processCameraLoop);
}

async function startCamera() {
    if (!pose) {
        showToast('MediaPipe modeli yüklenemedi. İnternet bağlantısını kontrol edin.');
        return;
    }
    statusText.textContent = 'Kamera başlatılıyor...';
    try {
        const selectedDeviceId = cameraSelect.value;
        const videoConstraints = selectedDeviceId
            ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }
            : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } };

        activeStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints });
        videoElement.srcObject = activeStream;
        await videoElement.play();

        await refreshCameraDevices();

        isCameraRunning = true;
        btnIcon.textContent = '⏹️';
        btnText.textContent = 'Kamerayı Durdur';
        toggleCameraBtn.className = 'btn btn-danger';
        statusDot.className = 'dot active';
        statusText.textContent = 'Kamera devrede. Vücudunuzu kadraja yerleştirin.';

        processCameraLoop();
    } catch (err) {
        console.error(err);
        statusDot.className = 'dot warning';
        statusText.textContent = 'Kamera açılamadı: ' + err.message;
        showToast('Kamera başlatılamadı! Iriun Webcam veya fotoğraf testi kullanabilirsiniz.', 4000);
    }
}

toggleCameraBtn.addEventListener('click', () => {
    if (isCameraRunning) stopCamera();
    else startCamera();
});

cameraSelect.addEventListener('change', () => {
    if (isCameraRunning) {
        stopCamera();
        startCamera();
    }
});

function setMirrorState(mirrored) {
    isMirrored = mirrored;
    canvasElement.classList.toggle('mirrored', isMirrored);
    mirrorBtn.classList.toggle('active', isMirrored);
    mirrorBtn.title = isMirrored ? 'Ayna Modu (Açık)' : 'Ayna Modu (Kapalı)';
}

mirrorBtn.addEventListener('click', () => {
    setMirrorState(!isMirrored);
});

// Fotoğraftan Analiz Et
photoUploadInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file || !pose) return;

    if (isCameraRunning) stopCamera();
    setMirrorState(false);

    // Ölçüm kilidi varsa fotoğraf için aç
    isMeasurementLocked = false;
    measurementLockedBadge.classList.add('hidden');
    shoulderHistory = [];
    armHistory = [];

    const img = new Image();
    img.onload = async () => {
        statusText.textContent = 'Fotoğraf analiz ediliyor...';
        try {
            await pose.send({ image: img });
            URL.revokeObjectURL(img.src);
        } catch (err) {
            console.error(err);
            showToast('Fotoğraf işlenirken bir hata oluştu.');
        }
    };
    img.src = URL.createObjectURL(file);
    photoUploadInput.value = '';
});

// ==========================================
// 11. MOD SEKMELERİ YÖNETİMİ
// ==========================================
function switchMode(mode) {
    currentMode = mode;

    tabMeasure.classList.toggle('active', mode === 'measure');
    tabPosture.classList.toggle('active', mode === 'posture');

    tabMeasure.setAttribute('aria-selected', String(mode === 'measure'));
    tabPosture.setAttribute('aria-selected', String(mode === 'posture'));

    measureControls.classList.toggle('hidden', mode !== 'measure');
    postureControls.classList.toggle('hidden', mode !== 'posture');

    guidanceOverlay.classList.toggle('hidden', mode !== 'measure');
    postureHud.classList.toggle('hidden', mode !== 'posture');

    if (mode === 'measure') {
        statusText.textContent = 'Beden Ölçüm Modu Aktif.';
    } else {
        statusText.textContent = 'Biyomekanik Postür & Duruş Analizi Modu Aktif.';
    }
}

tabMeasure.addEventListener('click', () => switchMode('measure'));
tabPosture.addEventListener('click', () => switchMode('posture'));

// ==========================================
// 12. ÜST SAYFA GEÇİŞİ & BOY-KİLO ÖZ-EĞİTİM MODELİ
// ==========================================
const navCameraPage = document.getElementById('nav-camera-page');
const navPredictPage = document.getElementById('nav-predict-page');
const navCarbonPage = document.getElementById('nav-carbon-page');
const pageCamera = document.getElementById('page-camera');
const pagePredict = document.getElementById('page-predict');
const pageCarbon = document.getElementById('page-carbon');
const topCarbonPill = document.getElementById('top-carbon-pill');
const topCarbonVal = document.getElementById('top-carbon-val');

const predHeightInput = document.getElementById('pred-height');
const predWeightInput = document.getElementById('pred-weight');
const predGenderSelect = document.getElementById('pred-gender');
const runPredictBtn = document.getElementById('run-predict-btn');

const predModelBadge = document.getElementById('pred-model-badge');
const predTopSizeEl = document.getElementById('pred-top-size');
const predTopFitEl = document.getElementById('pred-top-fit');
const predBottomSizeEl = document.getElementById('pred-bottom-size');
const predBottomFitEl = document.getElementById('pred-bottom-fit');
const predBmiEl = document.getElementById('pred-bmi');
const predNeighborInfoEl = document.getElementById('pred-neighbor-info');

const actualTopSelect = document.getElementById('actual-top-size');
const actualBottomSelect = document.getElementById('actual-bottom-size');
const trainModelBtn = document.getElementById('train-model-btn');
const camActualTopSelect = document.getElementById('cam-actual-top');
const camActualBottomSelect = document.getElementById('cam-actual-bottom');
const cameraTrainBtn = document.getElementById('camera-train-btn');
const clearTrainBtn = document.getElementById('clear-train-btn');
const trainCountEl = document.getElementById('train-count');
const trainAccuracyEl = document.getElementById('train-accuracy');
const trainStatusLabelEl = document.getElementById('train-status-label');
const trainListEl = document.getElementById('train-list');

const STORAGE_TRAIN_KEY = 'fitgoz_size_training_v1';
const TOP_SIZE_CATALOG = [
    { code: 'XS', fit: 'Extra Small (Dar)' },
    { code: 'S', fit: 'Small (Slim Fit)' },
    { code: 'M', fit: 'Medium (Standart)' },
    { code: 'L', fit: 'Large (Rahat Kalıp)' },
    { code: 'XL', fit: 'Extra Large (Geniş)' },
    { code: 'XXL', fit: '2XL (Oversize)' }
];

function switchMainPage(page) {
    navCameraPage.classList.toggle('active', page === 'camera');
    navPredictPage.classList.toggle('active', page === 'predict');
    navCarbonPage.classList.toggle('active', page === 'carbon');

    navCameraPage.setAttribute('aria-selected', String(page === 'camera'));
    navPredictPage.setAttribute('aria-selected', String(page === 'predict'));
    navCarbonPage.setAttribute('aria-selected', String(page === 'carbon'));

    pageCamera.classList.toggle('hidden', page !== 'camera');
    pagePredict.classList.toggle('hidden', page !== 'predict');
    pageCarbon.classList.toggle('hidden', page !== 'carbon');
}

navCameraPage.addEventListener('click', () => switchMainPage('camera'));
navPredictPage.addEventListener('click', () => switchMainPage('predict'));
navCarbonPage.addEventListener('click', () => switchMainPage('carbon'));
topCarbonPill.addEventListener('click', () => switchMainPage('carbon'));

function getTrainSamples() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_TRAIN_KEY) || '[]');
    } catch {
        return [];
    }
}

function saveTrainSamples(samples) {
    try {
        localStorage.setItem(STORAGE_TRAIN_KEY, JSON.stringify(samples.slice(0, 100)));
    } catch {
        showToast('Yerel depolama alanı dolu.');
    }
}

function computeBasePrediction(heightCm, weightKg, gender) {
    const isFemale = gender === 'kadin';
    const topScore = isFemale
        ? (weightKg - 44) / 9.5 + (heightCm - 162) / 40
        : (weightKg - 52) / 10.5 + (heightCm - 170) / 38;

    const waistCm = isFemale
        ? 63 + (weightKg - 54) * 0.70 - (heightCm - 165) * 0.12
        : 70 + (weightKg - 62) * 0.72 - (heightCm - 175) * 0.15;

    const baseTopScore = clamp(topScore, 0, 5);
    const baseBottomW = clamp(waistCm / 2.54, 25, 44);
    const bmi = weightKg / ((heightCm / 100) ** 2);

    return { baseTopScore, baseBottomW, bmi };
}

function predictWithTrainedModel(heightCm, weightKg, gender, excludeId = null) {
    const base = computeBasePrediction(heightCm, weightKg, gender);
    const samples = getTrainSamples().filter(s => s.gender === gender && s.id !== excludeId);

    let totalWeight = 0;
    let weightedResTop = 0;
    let weightedResBottom = 0;
    let closeNeighbors = 0;

    samples.forEach(s => {
        const d2 = ((heightCm - s.height) / 14) ** 2 + ((weightKg - s.weight) / 9) ** 2;
        const k = Math.exp(-d2 / 2);
        if (k > 0.25) closeNeighbors++;
        totalWeight += k;
        weightedResTop += k * (s.actualTopIdx - s.baseTopScore);
        weightedResBottom += k * (s.actualBottomW - s.baseBottomW);
    });

    let finalTopIdx = Math.round(base.baseTopScore);
    let finalBottomW = Math.round(base.baseBottomW);
    let isTrainedAdjusted = false;

    if (totalWeight > 0.05) {
        const avgResTop = weightedResTop / totalWeight;
        const avgResBottom = weightedResBottom / totalWeight;
        const alpha = totalWeight / (totalWeight + 0.6);

        finalTopIdx = clamp(Math.round(base.baseTopScore + alpha * avgResTop), 0, 5);
        finalBottomW = clamp(Math.round(base.baseBottomW + alpha * avgResBottom), 25, 44);
        isTrainedAdjusted = closeNeighbors > 0 || alpha > 0.25;
    }

    const topInfo = TOP_SIZE_CATALOG[finalTopIdx];
    return {
        topIdx: finalTopIdx,
        topCode: topInfo.code,
        topFit: topInfo.fit,
        bottomW: finalBottomW,
        bottomCode: `W${finalBottomW}`,
        bottomFit: `~${Math.round(finalBottomW * 2.54)} cm bel uyumu`,
        bmi: base.bmi,
        baseTopScore: base.baseTopScore,
        baseBottomW: base.baseBottomW,
        closeNeighbors,
        isTrainedAdjusted
    };
}

function syncActualSelectorsToPrediction(pred) {
    actualTopSelect.value = String(pred.topIdx);
    const bottomOptions = Array.from(actualBottomSelect.options).map(o => parseInt(o.value, 10));
    const closestW = bottomOptions.reduce((prev, curr) =>
        Math.abs(curr - pred.bottomW) < Math.abs(prev - pred.bottomW) ? curr : prev
    );
    actualBottomSelect.value = String(closestW);
}

function runPrediction(syncActualDropdowns = false) {
    const h = clamp(parseFloat(predHeightInput.value) || 175, 100, 230);
    const w = clamp(parseFloat(predWeightInput.value) || 68, 25, 220);
    const gender = predGenderSelect.value;

    const pred = predictWithTrainedModel(h, w, gender);

    predTopSizeEl.textContent = pred.topCode;
    predTopFitEl.textContent = pred.topFit;
    predBottomSizeEl.textContent = pred.bottomCode;
    predBottomFitEl.textContent = pred.bottomFit;
    predBmiEl.textContent = pred.bmi.toFixed(1);
    predNeighborInfoEl.textContent = pred.closeNeighbors > 0
        ? `${pred.closeNeighbors} yakın kayıt`
        : 'Henüz yakın kayıt yok';

    if (pred.isTrainedAdjusted) {
        predModelBadge.textContent = '🧠 Eğitilmiş Model';
        predModelBadge.className = 'calib-pill good';
    } else {
        predModelBadge.textContent = '📐 Temel Model';
        predModelBadge.className = 'calib-pill';
    }

    if (syncActualDropdowns) {
        syncActualSelectorsToPrediction(pred);
    }
    return pred;
}

function computeModelAccuracy(samples) {
    if (samples.length === 0) return null;
    if (samples.length === 1) {
        const s = samples[0];
        const pred = predictWithTrainedModel(s.height, s.weight, s.gender);
        return pred.topIdx === s.actualTopIdx ? 100 : 0;
    }

    let exactOrNear = 0;
    samples.forEach(s => {
        const pred = predictWithTrainedModel(s.height, s.weight, s.gender, s.id);
        if (pred.topIdx === s.actualTopIdx) exactOrNear += 1;
        else if (Math.abs(pred.topIdx - s.actualTopIdx) === 1) exactOrNear += 0.5;
    });
    return Math.round((exactOrNear / samples.length) * 100);
}

function renderTrainHistory() {
    const samples = getTrainSamples();
    trainCountEl.textContent = String(samples.length);

    if (samples.length === 0) {
        trainAccuracyEl.textContent = '--';
        trainStatusLabelEl.textContent = 'Temel Formül';
        trainListEl.innerHTML = '<li class="train-empty">Henüz eğitim verisi girilmedi. İlk veriyi girerek modeli eğitmeye başlayın.</li>';
        return;
    }

    const acc = computeModelAccuracy(samples);
    trainAccuracyEl.textContent = `%${acc}`;
    trainStatusLabelEl.textContent = samples.length >= 5 ? 'Yüksek Uyum (Aktif)' : 'Öğreniyor...';

    trainListEl.innerHTML = samples.map(s => {
        const genderLabel = s.gender === 'kadin' ? 'Kadın' : 'Erkek';
        const topCode = TOP_SIZE_CATALOG[s.actualTopIdx]?.code || 'M';
        const sourceTag = s.source === 'camera'
            ? `📷 Kamera (Omuz ${s.shoulderCm.toFixed(1)} / Göğüs ${s.chestCm} / Bel ${s.waistCm} cm)`
            : '⌨️ Boy-Kilo';
        return `
            <li class="train-item">
                <div class="train-item-main">
                    <span class="train-item-title">${s.height} cm • ${s.weight} kg (${genderLabel})</span>
                    <span class="train-item-meta">${sourceTag} • ${s.date}</span>
                </div>
                <div class="train-item-actions">
                    <span class="train-badge">${topCode} / W${s.actualBottomW}</span>
                    <button type="button" class="train-del-btn" data-id="${s.id}" title="Kaydı Sil">✕</button>
                </div>
            </li>
        `;
    }).join('');
}

trainListEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.train-del-btn');
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const updated = getTrainSamples().filter(s => s.id !== id);
    saveTrainSamples(updated);
    renderTrainHistory();
    runPrediction(false);
    showToast('Eğitim kaydı silindi.');
});

[predHeightInput, predWeightInput, predGenderSelect].forEach(el => {
    el.addEventListener('input', () => runPrediction(false));
    el.addEventListener('change', () => runPrediction(true));
});

runPredictBtn.addEventListener('click', () => {
    runPrediction(true);
    showToast('Beden tahmini güncellendi.');
});

trainModelBtn.addEventListener('click', () => {
    const h = clamp(parseFloat(predHeightInput.value) || 175, 100, 230);
    const w = clamp(parseFloat(predWeightInput.value) || 68, 25, 220);
    const gender = predGenderSelect.value;
    const actualTopIdx = parseInt(actualTopSelect.value, 10);
    const actualBottomW = parseInt(actualBottomSelect.value, 10);

    const base = computeBasePrediction(h, w, gender);
    const entry = {
        id: Date.now(),
        height: h,
        weight: w,
        gender,
        actualTopIdx,
        actualBottomW,
        baseTopScore: base.baseTopScore,
        baseBottomW: base.baseBottomW,
        date: new Date().toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    };

    const samples = getTrainSamples();
    samples.unshift(entry);
    saveTrainSamples(samples);

    renderTrainHistory();
    runPrediction(false);
    logCarbonSaving(
        `🧠 Boy-Kilo Model Eğitimi (${h} cm, ${w} kg)`,
        0.35,
        `Gerçek beden öğretildi: ${TOP_SIZE_CATALOG[actualTopIdx].code} / W${actualBottomW}`,
        0
    );
    playTone(760, 0.14);
    showToast(`Model eğitildi! (${h} cm, ${w} kg → ${TOP_SIZE_CATALOG[actualTopIdx].code} / W${actualBottomW})`);
});

[camActualTopSelect, camActualBottomSelect].forEach(el => {
    el.addEventListener('change', () => {
        hasUserEditedCamTrainSelect = true;
    });
});

cameraTrainBtn.addEventListener('click', () => {
    if (!lastMeasurementReport) {
        showToast('Önce kamera veya fotoğraf ile ölçüm alın.');
        return;
    }

    const m = lastMeasurementReport;
    const h = clamp(parseFloat(heightInput.value) || 175, 100, 230);
    const w = clamp(parseFloat(weightInput.value) || 68, 25, 220);
    const gender = genderSelect.value;
    const actualTopIdx = parseInt(camActualTopSelect.value, 10);
    const actualBottomW = parseInt(camActualBottomSelect.value, 10);
    const base = computeBasePrediction(h, w, gender);

    const entry = {
        id: Date.now(),
        source: 'camera',
        height: h,
        weight: w,
        gender,
        shoulderCm: Number(m.shoulderCm.toFixed(1)),
        chestCm: m.chestCm,
        waistCm: m.waistCm,
        actualTopIdx,
        actualBottomW,
        baseTopScore: base.baseTopScore,
        baseBottomW: base.baseBottomW,
        baseTopIdx: typeof m.baseTopIdx === 'number' ? m.baseTopIdx : m.topIdx,
        date: new Date().toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    };

    const samples = getTrainSamples();
    samples.unshift(entry);
    saveTrainSamples(samples);

    hasUserEditedCamTrainSelect = false;
    renderTrainHistory();
    runPrediction(false);

    // Güncel kamera sonucuna da öğrenilmiş ayarı hemen uygula
    const isFemale = gender === 'kadin';
    const baseSizes = determineClothingSizes(m.shoulderCm, m.chestCm, m.waistCm, isFemale);
    const updatedSizes = applyTrainedCameraAdjustment(baseSizes, {
        heightCm: h,
        weightKg: w,
        gender,
        shoulderCm: m.shoulderCm,
        chestCm: m.chestCm,
        waistCm: m.waistCm
    });
    applyMeasurementOutputs({ ...m, ...updatedSizes });

    logCarbonSaving(
        `📷 Kamera ile Model Eğitimi (Omuz ${m.shoulderCm.toFixed(1)} cm)`,
        0.45,
        `Kişisel kalibrasyon: ${TOP_SIZE_CATALOG[actualTopIdx].code} / W${actualBottomW}`,
        0
    );
    playTone(760, 0.14);
    showToast(`Kamerayla eğitildi! (Omuz ${m.shoulderCm.toFixed(1)} cm → ${TOP_SIZE_CATALOG[actualTopIdx].code} / W${actualBottomW})`);
});

clearTrainBtn.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_TRAIN_KEY);
    renderTrainHistory();
    runPrediction(false);
    renderCarbonDashboard();
    updateCarbonSimulator();
    showToast('Tüm eğitim verileri sıfırlandı.');
});

// ==========================================
// 13. KARBON AYAK İZİ & SÜRDÜRÜLEBİLİRLİK MODÜLÜ
// ==========================================
const STORAGE_CARBON_KEY = 'fitgoz_carbon_stats_v1';
const carbonTotalKgEl = document.getElementById('carbon-total-kg');
const carbonReturnsEl = document.getElementById('carbon-returns-prevented');
const carbonWasteEl = document.getElementById('carbon-waste-saved');
const carbonTreeEqEl = document.getElementById('carbon-tree-eq');
const resetCarbonBtn = document.getElementById('reset-carbon-btn');
const carbonModelBonusEl = document.getElementById('carbon-model-bonus');
const carbonLogCountEl = document.getElementById('carbon-log-count');
const carbonAvgKgEl = document.getElementById('carbon-avg-kg');
const carbonLogListEl = document.getElementById('carbon-log-list');

const simOrdersInput = document.getElementById('sim-orders');
const simShippingSelect = document.getElementById('sim-shipping');
const simWithoutValEl = document.getElementById('sim-without-val');
const simSavedValEl = document.getElementById('sim-saved-val');
const simKmValEl = document.getElementById('sim-km-val');

function getCarbonState() {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_CARBON_KEY) || '{"totalKg":0,"returnsPrevented":0,"logs":[]}');
    } catch {
        return { totalKg: 0, returnsPrevented: 0, logs: [] };
    }
}

function saveCarbonState(state) {
    try {
        localStorage.setItem(STORAGE_CARBON_KEY, JSON.stringify({
            totalKg: Number(state.totalKg.toFixed(3)),
            returnsPrevented: state.returnsPrevented,
            logs: state.logs.slice(0, 40)
        }));
    } catch {
        // Storage doluysa devam et
    }
}

function logCarbonSaving(title, co2Kg, detail, returnsPrevented = 0) {
    const state = getCarbonState();
    state.totalKg += co2Kg;
    state.returnsPrevented += returnsPrevented;
    state.logs.unshift({
        title,
        co2Kg: Number(co2Kg.toFixed(2)),
        detail,
        date: new Date().toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    });
    saveCarbonState(state);
    renderCarbonDashboard();
    updateCarbonSimulator();
}

function renderCarbonDashboard() {
    const state = getCarbonState();
    const samplesCount = getTrainSamples().length;
    const totalKg = state.totalKg;
    const wasteG = Math.round(state.returnsPrevented * 150 + totalKg * 60);
    const treeEq = totalKg / 21;
    const riskAfter = Math.max(4, Math.round(14 - Math.min(10, samplesCount * 1.5)));

    topCarbonVal.textContent = totalKg.toFixed(2);
    carbonTotalKgEl.textContent = totalKg.toFixed(2);
    carbonReturnsEl.textContent = String(state.returnsPrevented);
    carbonWasteEl.textContent = wasteG >= 1000 ? `${(wasteG / 1000).toFixed(2)} kg` : `${wasteG} g`;
    carbonTreeEqEl.textContent = treeEq.toFixed(2);
    carbonModelBonusEl.textContent = `İade Riski: %35 → %${riskAfter}`;

    carbonLogCountEl.textContent = `${state.logs.length} işlem`;
    const avg = state.logs.length > 0 ? totalKg / state.logs.length : 0;
    carbonAvgKgEl.textContent = `${avg.toFixed(2)} kg CO₂`;

    if (state.logs.length === 0) {
        carbonLogListEl.innerHTML = '<li class="train-empty">Kamera ölçümü, model eğitimi veya Google Alışveriş araması yaptığınızda önlenen karbon ayak izi burada birikir.</li>';
        return;
    }

    carbonLogListEl.innerHTML = state.logs.map(item => `
        <li class="train-item">
            <div class="train-item-main">
                <span class="train-item-title">${item.title}</span>
                <span class="train-item-meta">${item.detail} • ${item.date}</span>
            </div>
            <span class="train-badge">+${item.co2Kg.toFixed(2)} kg CO₂</span>
        </li>
    `).join('');
}

function updateCarbonSimulator() {
    const orders = clamp(parseInt(simOrdersInput.value, 10) || 12, 1, 200);
    const co2PerReturn = parseFloat(simShippingSelect.value) || 1.2;
    const samplesCount = getTrainSamples().length;

    const baseReturnRate = 0.35;
    const reducedReturnRate = Math.max(0.04, 0.14 - Math.min(0.10, samplesCount * 0.015));

    const withoutCo2 = orders * baseReturnRate * co2PerReturn;
    const savedCo2 = orders * (baseReturnRate - reducedReturnRate) * co2PerReturn;
    const kmEq = savedCo2 / 0.14;

    simWithoutValEl.textContent = `${withoutCo2.toFixed(1)} kg CO₂/yıl`;
    simSavedValEl.textContent = `${savedCo2.toFixed(1)} kg CO₂/yıl`;
    simKmValEl.textContent = `~${Math.round(kmEq)} km araç sürüşü`;
}

[simOrdersInput, simShippingSelect].forEach(el => {
    el.addEventListener('input', updateCarbonSimulator);
    el.addEventListener('change', updateCarbonSimulator);
});

resetCarbonBtn.addEventListener('click', () => {
    localStorage.removeItem(STORAGE_CARBON_KEY);
    renderCarbonDashboard();
    showToast('Karbon ayak izi günlüğü sıfırlandı.');
});

// ==========================================
// 14. BAŞLANGIÇ KURULUMU
// ==========================================
loadProfile();
setMirrorState(true);
switchMode('measure');
switchMainPage('camera');
renderTrainHistory();
runPrediction(true);
renderCarbonDashboard();
updateCarbonSimulator();
refreshCameraDevices();
