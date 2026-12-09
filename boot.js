const status = document.getElementById('offline-status');
let workerReady = false;

if ('serviceWorker' in navigator) {
    try {
        await navigator.serviceWorker.register('./sw.js');
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
            await new Promise(resolve => {
                navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true });
                setTimeout(resolve, 5000);
            });
        }
        workerReady = !!navigator.serviceWorker.controller;
    } catch (error) {
        console.warn('Service worker registration failed:', error);
        status.textContent = 'オフライン準備失敗';
    }
}

let modelLoadPromise = null;
window.loadAiModel = () => {
    if (modelLoadPromise) return modelLoadPromise;
    const retry = document.getElementById('btn-retry-ai');
    retry.hidden = true;
    modelLoadPromise = (async () => {
        document.getElementById('ai-tactic-badge').textContent = '推論モデルを準備中';
        const { pipeline, env } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0');
        env.allowLocalModels = false;
        env.useBrowserCache = true;
        window.TransformersLib = { pipeline };
        try { await navigator.storage?.persist?.(); } catch {}
        await window.initLocalAI();
    })().catch(error => {
        console.warn('Transformers.js unavailable; fallback tactics remain active:', error);
        document.getElementById('ai-tactic-badge').textContent = '戦術AIで援護中';
        document.getElementById('ai-advice-text').textContent =
            '推論モデルが読み込めないため、ルールベースの戦術AIで援護中。';
        retry.hidden = false;
        modelLoadPromise = null;
    });
    return modelLoadPromise;
};
document.getElementById('btn-retry-ai').addEventListener('click', () => window.loadAiModel());

const load = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
});

try {
    await load('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
    try {
        await load('https://cdnjs.cloudflare.com/ajax/libs/tone/14.8.49/Tone.js');
    } catch (error) {
        console.warn('Audio is unavailable:', error);
    }
    await load('./game.js');
    const startButton = document.getElementById('btn-start-game');
    startButton.disabled = false;
    startButton.textContent = '出撃する';
    status.textContent = workerReady
        ? 'ゲーム本体を保存済み。AIモデルも読み込み後にキャッシュされる。'
        : 'オフライン保存未確認';
    // 初回から自動でAIモデルを読み込み、完了を待たずにプレイできる。
    if (document.getElementById('btn-toggle-ai').getAttribute('aria-pressed') === 'true') {
        window.loadAiModel();
    }
} catch (error) {
    console.error('Failed to start game:', error);
    status.textContent = 'ゲームの取得に失敗。オンラインで再読み込みしてください。';
    document.getElementById('btn-start-game').textContent = '読み込み失敗';
}

let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    document.getElementById('install').hidden = false;
});
document.getElementById('install').onclick = () => installPrompt?.prompt();
