export interface VisualizerParams {
    bars: { count: number; spacing: number; scale: number; offset: number; symmetric: boolean; verticalSymmetric: boolean; color1: string; color2: string };
    wave: { thickness: number; amplitude: number; opacity: number; color: string };
    particles: { count: number; speed: number; reactivity: number; color: string };
}

export interface VisualizerOptions {
    width: number;
    height: number;
    pixelRatio: { x: number; y: number };
    style: 'bars' | 'wave' | 'particles';
    params: VisualizerParams;
}

class Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;

    constructor(width: number, height: number) {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        this.vx = (Math.random() - 0.5) * 2;
        this.vy = (Math.random() - 0.5) * 2;
        this.size = Math.random() * 2 + 1;
        this.color = `hsl(${260 + Math.random() * 60}, 100%, 70%)`;
    }

    update(energy: number) {
        this.x += this.vx * (1 + energy * 5);
        this.y += this.vy * (1 + energy * 5);
    }
}

export class VisualizerEngine {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private particles: Particle[] = [];

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not get 2D context');
        this.ctx = context;

        for (let i = 0; i < 200; i++) {
            this.particles.push(new Particle(2000, 2000));
        }
    }

    render(freqData: Uint8Array, timeData: Uint8Array, options: VisualizerOptions) {
        const { width, height, pixelRatio, style, params } = options;
        const { ctx } = this;

        // Set internal canvas dimensions
        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
        }

        ctx.clearRect(0, 0, width, height);
        ctx.save();
        ctx.scale(pixelRatio.x, pixelRatio.y);

        const logicalWidth = width / pixelRatio.x;
        const logicalHeight = height / pixelRatio.y;

        if (style === 'bars') {
            this.renderBars(freqData, logicalWidth, logicalHeight, params.bars);
        } else if (style === 'wave') {
            this.renderWave(timeData, logicalWidth, logicalHeight, params.wave);
        } else if (style === 'particles') {
            this.renderParticles(freqData, logicalWidth, logicalHeight, params.particles);
        }

        ctx.restore();
    }

    private renderBars(freqData: Uint8Array, width: number, height: number, p: VisualizerParams['bars']) {
        const { ctx } = this;
        const count = p.count;
        const spacing = p.spacing;
        const barWidth = (width - (count - 1) * spacing) / count;

        for (let i = 0; i < count; i++) {
            let val = 0;
            let rawFreq = 0;
            if (p.symmetric) {
                // Determine center point(s). For odd count=5: centers are 2. For even count=6: centers are 2, 3
                // Distance from center: i=0 -> dist=2.5, i=1 -> 1.5, i=2 -> 0.5, i=3 -> 0.5
                const center = (count - 1) / 2;
                const distFromCenter = Math.abs(i - center);
                // Math.floor(distFromCenter) will be 0 for the middle 2 in an even array
                const step = Math.floor(distFromCenter);
                const halfCount = Math.ceil(count / 2);
                const freqIndex = Math.floor((step / halfCount) * (freqData.length / 4));
                rawFreq = freqData[freqIndex] / 255;
            } else {
                const freqIndex = Math.floor((i / count) * (freqData.length / 4));
                rawFreq = freqData[freqIndex] / 255;
            }

            // Apply offset then scale, ensuring it doesn't drop below 0
            val = Math.max(0, rawFreq - p.offset) * p.scale;

            const barHeight = val * height * 0.8;

            if (p.verticalSymmetric) {
                const gradient = ctx.createLinearGradient(0, height / 2 + barHeight / 2, 0, height / 2 - barHeight / 2);
                gradient.addColorStop(0, p.color1);
                gradient.addColorStop(1, p.color2);
                ctx.fillStyle = gradient;

                ctx.fillRect(i * (barWidth + spacing), height / 2 - barHeight / 2, barWidth, barHeight);
            } else {
                const gradient = ctx.createLinearGradient(0, height, 0, height - barHeight);
                gradient.addColorStop(0, p.color1);
                gradient.addColorStop(1, p.color2);
                ctx.fillStyle = gradient;

                ctx.fillRect(i * (barWidth + spacing), height - barHeight, barWidth, barHeight);

                // Reflection (Solid color now, just darker or same)
                ctx.fillStyle = p.color2; // use solid color fallback instead of globalAlpha
                ctx.fillRect(i * (barWidth + spacing), height, barWidth, barHeight * 0.3);
            }
        }
    }

    private renderWave(timeData: Uint8Array, width: number, height: number, p: VisualizerParams['wave']) {
        const { ctx } = this;
        ctx.beginPath();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.thickness;
        ctx.lineJoin = 'round';
        // Removed globalAlpha setting

        const sliceWidth = width / timeData.length;
        let x = 0;

        for (let i = 0; i < timeData.length; i++) {
            const v = (timeData[i] / 128.0) - 1.0;
            const y = (height / 2) + v * (height / 2) * p.amplitude;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
            x += sliceWidth;
        }
        ctx.stroke();
    }

    private renderParticles(freqData: Uint8Array, width: number, height: number, p: VisualizerParams['particles']) {
        const { ctx } = this;
        let energy = 0;
        for (let i = 0; i < 16; i++) energy += freqData[i] / 255;
        energy /= 16;

        const activeParticles = this.particles.slice(0, p.count);

        activeParticles.forEach(particle => {
            particle.update(energy * p.reactivity * p.speed);
            if (particle.x < 0) particle.x = width;
            if (particle.x > width) particle.x = 0;
            if (particle.y < 0) particle.y = height;
            if (particle.y > height) particle.y = 0;

            ctx.beginPath();
            ctx.fillStyle = p.color || particle.color;
            ctx.arc(particle.x, particle.y, particle.size + energy * 20 * p.reactivity, 0, Math.PI * 2);
            ctx.fill();
        });
    }
}
