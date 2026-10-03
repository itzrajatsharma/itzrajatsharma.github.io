import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';

const PROXY =
  'https://voiceforge-model-proxy.skit.workers.dev';

env.remoteHost = PROXY;
env.remotePathTemplate = '{model}/resolve/{revision}';

env.allowLocalModels = false;
env.allowRemoteModels = true;

let tts = null;

function post(type, data = {}) {
  self.postMessage({
    type,
    ...data
  });
}

function debug(message) {
  console.log('[TTS DEBUG]', message);

  post('log', {
    message: '[DEBUG] ' + message
  });
}

self.addEventListener('error', (event) => {
  debug(
    'WORKER ERROR: ' +
    (event.message || 'Unknown error')
  );

  debug(
    'File: ' +
    (event.filename || 'unknown') +
    ' Line: ' +
    (event.lineno || 'unknown') +
    ' Column: ' +
    (event.colno || 'unknown')
  );
});

self.addEventListener('unhandledrejection', (event) => {
  debug(
    'UNHANDLED PROMISE ERROR: ' +
    (
      event.reason?.stack ||
      event.reason?.message ||
      String(event.reason)
    )
  );
});

function progressCallback(p) {
  const value =
    typeof p?.progress === 'number'
      ? p.progress
      : null;

  const file =
    p?.file
      ? ` — ${p.file}`
      : '';

  post('status', {
    title: 'Loading model',
    message: `Downloading/loading Kokoro${file}`,
    progress: value
  });
}

async function load() {
  debug('load() started');

  if (tts) {
    debug('TTS model already loaded');
    return;
  }

  post('status', {
    title: 'Starting',
    message: 'Preparing local Kokoro TTS…'
  });

  debug('Checking WebGPU');

  const hasGPU =
    typeof navigator !== 'undefined' &&
    !!navigator.gpu;

  debug('WebGPU available: ' + hasGPU);

  if (hasGPU) {
    try {
      debug('Trying WebGPU + fp32');

      tts = await KokoroTTS.from_pretrained(
        MODEL,
        {
          dtype: 'fp32',
          device: 'webgpu',
          progress_callback: progressCallback
        }
      );

      debug('WebGPU model loaded successfully');

      post('ready', {
        device: 'WebGPU'
      });

      return;

    } catch (e) {
      debug(
        'WebGPU FAILED: ' +
        (
          e?.stack ||
          e?.message ||
          String(e)
        )
      );

      tts = null;
    }
  }

  debug('Starting WASM fallback');

  try {
    tts = await KokoroTTS.from_pretrained(
      MODEL,
      {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: progressCallback
      }
    );

    debug('WASM model loaded successfully');

    post('ready', {
      device: 'WASM'
    });

  } catch (e) {
    debug(
      'WASM FAILED: ' +
      (
        e?.stack ||
        e?.message ||
        String(e)
      )
    );

    throw e;
  }
}

self.onmessage = async (e) => {
  debug(
    'Received message: ' +
    JSON.stringify(e.data)
  );

  try {

    if (e.data.type === 'init') {

      debug('INIT received');

      await load();

      debug('INIT completed');

      return;
    }

    if (e.data.type === 'generate') {

      debug('GENERATE received');

      await load();

      const {
        text,
        voice,
        speed
      } = e.data;

      debug(
        `Generating: ${text.length} chars, voice=${voice}, speed=${speed}`
      );

      const out = await tts.generate(
        text,
        {
          voice,
          speed
        }
      );

      debug('Audio generated');

      const blob = out.toBlob();

      debug(
        `Audio blob created: ${blob.size} bytes`
      );

      post('audio', {
        blob
      });

      return;
    }

    debug(
      'Unknown message type: ' +
      e.data.type
    );

  } catch (err) {

    const message =
      err?.stack ||
      err?.message ||
      String(err);

    debug(
      'EXCEPTION: ' +
      message
    );

    post('error', {
      message
    });
  }
};