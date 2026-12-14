import type { OffscreenMessage, RuntimeResponse } from '../shared/types';
import { FocusAudioEngine } from './audioEngine';

const engine = new FocusAudioEngine();

chrome.runtime.onMessage.addListener(
  (
    message: OffscreenMessage | { target?: string },
    _sender,
    sendResponse: (res: RuntimeResponse) => void
  ) => {
    // Only handle messages explicitly targeted at the offscreen document
    if (!message || message.target !== 'offscreen') {
      return false;
    }

    (async () => {
      try {
        const msg = message as OffscreenMessage;
        switch (msg.type) {
          case 'OFFSCREEN_PING': {
            sendResponse({ ok: true });
            return;
          }
          case 'OFFSCREEN_AUDIO_SYNC': {
            await engine.sync(msg.state, msg.customTrackIds);
            sendResponse({ ok: true });
            return;
          }
          case 'OFFSCREEN_AUDIO_STOP': {
            engine.stopAll();
            sendResponse({ ok: true });
            return;
          }
          case 'OFFSCREEN_PLAY_CHIME': {
            await engine.playChime(msg.variant);
            sendResponse({ ok: true });
            return;
          }
          default:
            sendResponse({ ok: false, error: 'Unknown offscreen message' });
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();

    return true;
  }
);
