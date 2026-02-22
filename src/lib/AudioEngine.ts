export class AudioEngine {
    private context: AudioContext;
    private source: AudioBufferSourceNode | null = null;
    private analyser: AnalyserNode;
    private buffer: AudioBuffer | null = null;
    private startTime: number = 0;
    private pausedAt: number = 0;
    private isPlaying: boolean = false;

    constructor() {
        this.context = new (window.AudioContext || (window as any).webkitAudioContext)();
        this.analyser = this.context.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.connect(this.context.destination);
    }

    async loadFile(file: File): Promise<AudioBuffer> {
        const arrayBuffer = await file.arrayBuffer();
        this.buffer = await this.context.decodeAudioData(arrayBuffer);
        return this.buffer;
    }

    play(offset: number = 0) {
        if (!this.buffer) return;
        this.stop();

        this.source = this.context.createBufferSource();
        this.source.buffer = this.buffer;
        this.source.connect(this.analyser);

        const startFrom = offset || this.pausedAt;
        this.source.start(0, startFrom);
        this.startTime = this.context.currentTime - startFrom;
        this.isPlaying = true;
    }

    pause() {
        if (!this.isPlaying) return;
        this.stop();
        this.pausedAt = this.context.currentTime - this.startTime;
        this.isPlaying = false;
    }

    stop() {
        if (this.source) {
            this.source.stop();
            this.source.disconnect();
        }
        this.isPlaying = false;
    }

    getFrequencyData(): Uint8Array {
        const data = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteFrequencyData(data);
        return data;
    }

    getTimeData(): Uint8Array {
        const data = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(data);
        return data;
    }

    getCurrentTime(): number {
        if (this.isPlaying) {
            return this.context.currentTime - this.startTime;
        }
        return this.pausedAt;
    }

    getDuration(): number {
        return this.buffer ? this.buffer.duration : 0;
    }

    getWaveformData(width: number): number[] {
        if (!this.buffer) return [];
        const rawData = this.buffer.getChannelData(0);
        const samplesPerPixel = Math.floor(rawData.length / width);
        const peaks = [];
        for (let i = 0; i < width; i++) {
            let max = 0;
            for (let j = 0; j < samplesPerPixel; j++) {
                const val = Math.abs(rawData[i * samplesPerPixel + j]);
                if (val > max) max = val;
            }
            peaks.push(max);
        }
        return peaks;
    }

    getBeatMarkers(): number[] {
        if (!this.buffer) return [];
        const rawData = this.buffer.getChannelData(0);
        const sampleRate = this.buffer.sampleRate;
        const beats: number[] = [];
        const threshold = 0.3; // Lower threshold for simple peak detection
        const windowSize = Math.floor(sampleRate * 0.05); // 50ms window

        for (let i = 0; i < rawData.length; i += windowSize) {
            let sum = 0;
            for (let j = 0; j < windowSize && i + j < rawData.length; j++) {
                sum += rawData[i + j] * rawData[i + j];
            }
            const rms = Math.sqrt(sum / windowSize);
            if (rms > threshold) {
                beats.push(i / sampleRate);
                i += Math.floor(sampleRate * 0.3); // Skip 300ms
            }
        }
        return beats;
    }
}

export const audioEngine = new AudioEngine();
