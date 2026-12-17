import math
import os
import wave
import struct
import numpy as np

OUT_DIR = "assets/audio"
os.makedirs(OUT_DIR, exist_ok=True)
SR = 44100


def save_wav(filename: str, samples: np.ndarray) -> None:
    peak = np.max(np.abs(samples))
    if peak > 0.95:
        samples = samples * (0.95 / peak)
    pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Wrote {path} ({len(samples) / SR:.2f}s)")


def env_exp(t: np.ndarray, attack: float, decay: float) -> np.ndarray:
    a = np.clip(t / max(attack, 1e-5), 0.0, 1.0)
    d = np.exp(-np.maximum(t - attack, 0.0) / max(decay, 1e-5))
    return a * d


# 1. Subtle warm wood/brass UI click
def make_ui_click() -> None:
    dur = 0.08
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    body = np.sin(2 * np.pi * 620 * t) * env_exp(t, 0.002, 0.018)
    overtone = np.sin(2 * np.pi * 1240 * t) * 0.35 * env_exp(t, 0.001, 0.012)
    sig = (body + overtone) * 0.45
    save_wav("sfx_ui.wav", sig)


# 2. Gentle brass detent / step-button tick
def make_tick() -> None:
    dur = 0.06
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = (
        np.sin(2 * np.pi * 480 * t) * env_exp(t, 0.0015, 0.014)
        + np.sin(2 * np.pi * 960 * t) * 0.25 * env_exp(t, 0.001, 0.008)
    ) * 0.38
    save_wav("sfx_tick.wav", sig)


# 3. Camera reset soft whoosh + chime
def make_reset() -> None:
    dur = 0.32
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 360 + 180 * (t / dur)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = np.sin(phase) * env_exp(t, 0.02, 0.11) * 0.3
    chime = np.sin(2 * np.pi * 784 * t) * env_exp(np.maximum(t - 0.05, 0), 0.005, 0.09) * 0.25
    save_wav("sfx_reset.wav", tone + chime)


# 4. Gentle magnetic snap shimmer when locking into target angle
def make_snap() -> None:
    dur = 0.42
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = np.zeros_like(t)
    for freq, amp, delay in [(523.25, 0.38, 0.0), (659.25, 0.32, 0.04), (1046.5, 0.22, 0.08)]:
        dt = np.maximum(t - delay, 0.0)
        mask = (t >= delay).astype(np.float64)
        sig += mask * amp * np.sin(2 * np.pi * freq * dt) * env_exp(dt, 0.004, 0.14)
    save_wav("sfx_snap.wav", sig)


# 5. Warm brass key unlock + harmonic music-box clear fanfare
def make_clear() -> None:
    dur = 1.65
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = np.zeros_like(t)
    # Mechanical lock click at t=0.0
    click_t = t
    sig += (
        (np.sin(2 * np.pi * 320 * click_t) + 0.5 * np.sin(2 * np.pi * 880 * click_t))
        * env_exp(click_t, 0.001, 0.022)
        * 0.35
    )
    # Warm harp / music-box arpeggio (D major 9: D5, F#5, A5, C#6, E6)
    notes = [
        (587.33, 0.06, 0.40, 0.48),
        (739.99, 0.16, 0.36, 0.52),
        (880.00, 0.26, 0.36, 0.58),
        (1108.73, 0.36, 0.30, 0.65),
        (1174.66, 0.48, 0.38, 0.85),
    ]
    for freq, delay, amp, decay in notes:
        dt = np.maximum(t - delay, 0.0)
        mask = (t >= delay).astype(np.float64)
        fundamental = np.sin(2 * np.pi * freq * dt)
        harmonic2 = 0.28 * np.sin(2 * np.pi * freq * 2.0 * dt) * np.exp(-dt / 0.18)
        harmonic3 = 0.10 * np.sin(2 * np.pi * freq * 3.0 * dt) * np.exp(-dt / 0.10)
        sig += mask * amp * (fundamental + harmonic2 + harmonic3) * env_exp(dt, 0.005, decay)
    # Warm low D4 resonance
    dt = np.maximum(t - 0.06, 0.0)
    sig += (t >= 0.06) * 0.22 * np.sin(2 * np.pi * 293.66 * dt) * env_exp(dt, 0.02, 0.9)
    save_wav("sfx_clear.wav", sig)


if __name__ == "__main__":
    make_ui_click()
    make_tick()
    make_reset()
    make_snap()
    make_clear()
