import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Play, Pause, Download, Settings, Music, Layers, Scissors, Split, Save,
  ZoomIn, ZoomOut, SkipBack, PlayCircle, Upload, Maximize2, Palette
} from 'lucide-react';
import { audioEngine } from './lib/AudioEngine';
import { VisualizerEngine } from './lib/VisualizerEngine';
import type { VisualizerParams } from './lib/VisualizerEngine';
import '../index.css';

interface Segment {
  start: number;
  end: number;
  style: 'bars' | 'wave' | 'particles';
  params: VisualizerParams;
}

const DEFAULT_PARAMS: VisualizerParams = {
  bars: { count: 32, spacing: 2, scale: 1, offset: 0, symmetric: false, verticalSymmetric: false, color1: '#8b5cf6', color2: '#ec4899' },
  wave: { thickness: 2, amplitude: 1, opacity: 0.8, color: '#ec4899' },
  particles: { count: 100, speed: 1, reactivity: 1, color: '#8b5cf6' }
};

const App: React.FC = () => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [resolution, setResolution] = useState({ width: 1280, height: 720 });
  const [pixelRatio, setPixelRatio] = useState({ x: 1, y: 1 });
  const [visualStyle, setVisualStyle] = useState<'bars' | 'wave' | 'particles'>('bars');
  const [globalParams, setGlobalParams] = useState<VisualizerParams>(DEFAULT_PARAMS);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [beats, setBeats] = useState<number[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [selectedSegmentIndices, setSelectedSegmentIndices] = useState<number[]>([]);
  const [zoom, setZoom] = useState(1); // Timeline zoom
  const [viewportZoom, setViewportZoom] = useState(1); // Preview integer zoom
  const [selection, setSelection] = useState({ start: 0, end: 10 });
  // in seconds

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const visualizerRef = useRef<VisualizerEngine | null>(null);
  const requestRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Initialize visualizer
  useEffect(() => {
    if (canvasRef.current) {
      visualizerRef.current = new VisualizerEngine(canvasRef.current);
    }
  }, []);

  // Animation Loop
  const animate = useCallback(() => {
    if (visualizerRef.current) {
      const time = audioEngine.getCurrentTime();
      setCurrentTime(time);

      // Direct DOM update for smooth playhead
      if (playheadRef.current && duration > 0) {
        playheadRef.current.style.left = `${(time / duration) * 100}%`;
      }
      // Auto-switch style and params based on current segment
      let currentStyle = visualStyle;
      let currentParams = globalParams;

      const activeSeg = segments.find((s: Segment) => time >= s.start && time < s.end);
      if (activeSeg) {
        currentStyle = activeSeg.style;
        currentParams = activeSeg.params;
      }

      const freqData = audioEngine.getFrequencyData();
      const timeData = audioEngine.getTimeData();
      visualizerRef.current.render(freqData, timeData, {
        width: resolution.width,
        height: resolution.height,
        pixelRatio: pixelRatio,
        style: currentStyle,
        params: currentParams
      });
    }
    requestRef.current = requestAnimationFrame(animate);
  }, [resolution, pixelRatio, visualStyle, segments]);

  useEffect(() => {
    if (isPlaying) {
      requestRef.current = requestAnimationFrame(animate);
    } else {
      cancelAnimationFrame(requestRef.current);
    }
    return () => cancelAnimationFrame(requestRef.current);
  }, [isPlaying, animate]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const buffer = await audioEngine.loadFile(file);
      const dur = buffer.duration;
      const bts = audioEngine.getBeatMarkers();

      setDuration(dur);
      setWaveform(audioEngine.getWaveformData(1000));
      setBeats(bts);
      setSelection({ start: 0, end: Math.min(10, dur) });

      // Create segments every 16 beats or 5 seconds if no beats
      const newSegments: Segment[] = [];
      const styles: Array<'bars' | 'wave' | 'particles'> = ['bars', 'wave', 'particles'];

      if (bts.length > 0) {
        for (let i = 0; i < bts.length; i += 16) {
          const start = bts[i];
          const end = bts[Math.min(i + 16, bts.length - 1)] || dur;
          newSegments.push({
            start,
            end,
            style: styles[Math.floor(i / 16) % styles.length],
            params: { ...DEFAULT_PARAMS }
          });
        }
      } else {
        for (let t = 0; t < dur; t += 5) {
          newSegments.push({
            start: t,
            end: Math.min(t + 5, dur),
            style: styles[Math.floor(t / 5) % styles.length],
            params: { ...DEFAULT_PARAMS }
          });
        }
      }
      setSegments(newSegments);
      setIsPlaying(false);
    }
  };

  const updateSegmentStyle = (style: 'bars' | 'wave' | 'particles') => {
    if (selectedSegmentIndices.length > 0) {
      const newSegments = [...segments];
      selectedSegmentIndices.forEach(idx => {
        newSegments[idx] = { ...newSegments[idx], style };
      });
      setSegments(newSegments);
    } else {
      setVisualStyle(style);
    }
  };

  const handleSegmentClick = (index: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey) {
      if (selectedSegmentIndices.includes(index)) {
        setSelectedSegmentIndices(selectedSegmentIndices.filter(i => i !== index));
      } else {
        setSelectedSegmentIndices([...selectedSegmentIndices, index]);
      }
    } else if (e.shiftKey && selectedSegmentIndices.length > 0) {
      const start = Math.min(...selectedSegmentIndices);
      const end = index;
      const min = Math.min(start, end);
      const max = Math.max(start, end);
      const range = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      setSelectedSegmentIndices(range);
    } else {
      setSelectedSegmentIndices([index]);
    }
  };

  const handleRulerClick = (e: React.MouseEvent) => {
    if (!timelineRef.current || duration === 0) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const time = Math.max(0, Math.min(duration, (x / rect.width) * duration));
    audioEngine.play(time);
    setIsPlaying(true);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const updateParam = (style: keyof VisualizerParams, key: string, value: any) => {
    if (selectedSegmentIndices.length > 0) {
      const newSegments = [...segments];
      selectedSegmentIndices.forEach(idx => {
        const seg = newSegments[idx];
        const updatedParams = { ...seg.params };
        if (style === 'bars') updatedParams.bars = { ...updatedParams.bars, [key]: value };
        if (style === 'wave') updatedParams.wave = { ...updatedParams.wave, [key]: value };
        if (style === 'particles') updatedParams.particles = { ...updatedParams.particles, [key]: value };
        newSegments[idx] = { ...seg, params: updatedParams };
      });
      setSegments(newSegments);
    } else {
      const newParams = { ...globalParams };
      if (style === 'bars') newParams.bars = { ...newParams.bars, [key]: value };
      if (style === 'wave') newParams.wave = { ...newParams.wave, [key]: value };
      if (style === 'particles') newParams.particles = { ...newParams.particles, [key]: value };
      setGlobalParams(newParams);
    }
  };

  const loadProject = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        if (data.segments) setSegments(data.segments);
        if (data.globalParams) setGlobalParams(data.globalParams);
        if (data.resolution) setResolution(data.resolution);
        if (data.pixelRatio) setPixelRatio(data.pixelRatio);
        if (data.visualStyle) setVisualStyle(data.visualStyle);
      } catch (err) {
        console.error('Failed to load project', err);
      }
    };
    reader.readAsText(file);
  };

  const splitSegmentManual = () => {
    if (selectedSegmentIndices.length !== 1) return;
    const activeIdx = selectedSegmentIndices[0];
    const seg = segments[activeIdx];
    if (currentTime <= seg.start || currentTime >= seg.end) return;

    const newSegments = [...segments];
    const firstHalf: Segment = {
      ...seg,
      end: currentTime
    };
    const secondHalf: Segment = {
      ...seg,
      start: currentTime,
      params: JSON.parse(JSON.stringify(seg.params)) // Deep copy params
    };

    newSegments.splice(activeIdx, 1, firstHalf, secondHalf);
    setSegments(newSegments);
    setSelectedSegmentIndices([activeIdx + 1]);
  };

  const splitSegmentAuto = () => {
    if (selectedSegmentIndices.length !== 1) return;
    const activeIdx = selectedSegmentIndices[0];
    const seg = segments[activeIdx];

    // Find beats within this segment
    const beatsInSeg = beats.filter(b => b > seg.start && b < seg.end);

    const newParts: Segment[] = [];
    let lastTime = seg.start;

    if (beatsInSeg.length > 0) {
      // Split by every 4 beats
      for (let i = 3; i < beatsInSeg.length; i += 4) {
        newParts.push({
          ...seg,
          start: lastTime,
          end: beatsInSeg[i],
          params: JSON.parse(JSON.stringify(seg.params))
        });
        lastTime = beatsInSeg[i];
      }
    } else {
      // Split into 4 equal parts if no beats
      const step = (seg.end - seg.start) / 4;
      for (let i = 1; i < 4; i++) {
        newParts.push({
          ...seg,
          start: lastTime,
          end: seg.start + i * step,
          params: JSON.parse(JSON.stringify(seg.params))
        });
        lastTime = seg.start + i * step;
      }
    }

    // Add final part
    newParts.push({
      ...seg,
      start: lastTime,
      end: seg.end,
      params: JSON.parse(JSON.stringify(seg.params))
    });

    const newSegments = [...segments];
    newSegments.splice(activeIdx, 1, ...newParts);
    setSegments(newSegments);
    setSelectedSegmentIndices([]);
  };

  const saveProject = () => {
    const projectData = {
      version: '1.0',
      resolution,
      pixelRatio,
      visualStyle,
      globalParams,
      segments
    };
    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `project_${new Date().getTime()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const togglePlayback = () => {
    if (isPlaying) {
      audioEngine.pause();
    } else {
      audioEngine.play();
    }
    setIsPlaying(!isPlaying);
  };

  return (
    <div className="app-container" style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#050508' }}>
      {/* Header / Top Toolbar */}
      <div style={{
        height: 60,
        background: 'rgba(15, 15, 25, 0.8)',
        backdropFilter: 'blur(20px)',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        alignItems: 'center',
        padding: '0 24px',
        justifyContent: 'space-between',
        zIndex: 100
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 32,
            height: 32,
            background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 15px rgba(139, 92, 246, 0.5)'
          }}>
            <Music size={18} color="#fff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1rem', fontWeight: 'bold', margin: 0, letterSpacing: '0.5px' }}>VISUALIZER PRO</h1>
            <p style={{ fontSize: '0.6rem', color: 'var(--text-dim)', margin: 0 }}>AI POWERED ANALYSIS</p>
          </div>
        </div>

        {/* Master Settings inside Header */}
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.3)', padding: '4px 12px', borderRadius: 8, border: '1px solid var(--border-color)' }}>
            <Maximize2 size={14} style={{ color: 'var(--text-dim)' }} />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Res</span>
            <input
              type="number"
              style={{ width: 60, padding: '4px 8px', fontSize: '0.75rem', height: 26, background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4 }}
              value={resolution.width}
              onChange={e => setResolution({ ...resolution, width: Number(e.target.value) })}
            />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>x</span>
            <input
              type="number"
              style={{ width: 60, padding: '4px 8px', fontSize: '0.75rem', height: 26, background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4 }}
              value={resolution.height}
              onChange={e => setResolution({ ...resolution, height: Number(e.target.value) })}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.3)', padding: '4px 12px', borderRadius: 8, border: '1px solid var(--border-color)' }}>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Pixel Ratio</span>
            <input
              type="number"
              style={{ width: 50, padding: '4px 8px', fontSize: '0.75rem', height: 26, background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4 }}
              value={pixelRatio.x}
              onChange={e => setPixelRatio({ ...pixelRatio, x: Number(e.target.value) })}
              step="0.1"
            />
            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>x</span>
            <input
              type="number"
              style={{ width: 50, padding: '4px 8px', fontSize: '0.75rem', height: 26, background: 'rgba(0,0,0,0.4)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4 }}
              value={pixelRatio.y}
              onChange={e => setPixelRatio({ ...pixelRatio, y: Number(e.target.value) })}
              step="0.1"
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 4, background: 'rgba(0,0,0,0.3)', padding: 4, borderRadius: 8, border: '1px solid var(--border-color)' }}>
            <button className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.75rem' }} onClick={saveProject}>
              <Save size={14} style={{ marginRight: 6 }} /> Save Project
            </button>
            <button className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.75rem' }} onClick={() => document.getElementById('project-load')?.click()}>
              <Download size={14} style={{ marginRight: 6 }} /> Load Project
            </button>
            <input id="project-load" type="file" accept=".json" style={{ display: 'none' }} onChange={loadProject} />
          </div>

          <button className="btn-primary" onClick={() => fileInputRef.current?.click()} style={{ padding: '8px 16px', fontSize: '0.75rem' }}>
            <Upload size={14} style={{ marginRight: 8 }} /> Upload Audio
          </button>
          <input type="file" ref={fileInputRef} style={{ display: 'none' }} accept="audio/*" onChange={handleFileUpload} />
        </div>
      </div>

      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Visualizer Preview Area */}
        <div className="preview-section" style={{ flex: 1, position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
          {/* Viewport Zoom Controls */}
          <div style={{
            position: 'absolute',
            top: 20,
            left: 20,
            zIndex: 10,
            display: 'flex',
            gap: 8,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: 'blur(10px)',
            padding: 4,
            borderRadius: 8,
            border: '1px solid var(--border-color)'
          }}>
            {[1, 2, 4, 8].map(z => (
              <button
                key={z}
                onClick={() => setViewportZoom(z)}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 6,
                  border: 'none',
                  background: viewportZoom === z ? 'var(--accent-primary)' : 'transparent',
                  color: '#fff',
                  fontSize: '0.75rem',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                {z}x
              </button>
            ))}
            <div style={{ width: 1, background: 'var(--border-color)', margin: '4px 0' }} />
            <button
              className="btn-secondary"
              style={{ width: 32, height: 32, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              onClick={() => setViewportZoom(1)}
            >
              <Maximize2 size={14} />
            </button>
          </div>

          <div style={{
            flex: 1,
            display: 'flex',
            background: '#050508',
            overflow: 'auto',
            padding: 40,
            minWidth: 0,
            minHeight: 0
          }}>
            <div style={{ flex: 1, minWidth: 0, minHeight: 0 }} />
            <div style={{
              imageRendering: 'pixelated',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
              boxShadow: '0 30px 60px rgba(0,0,0,0.8)',
              border: '1px solid rgba(255,255,255,0.1)',
              background: '#000',
              flexShrink: 0
            }}>
              <canvas
                ref={canvasRef}
                style={{
                  width: resolution.width * viewportZoom,
                  height: resolution.height * viewportZoom,
                  display: 'block'
                }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0, minHeight: 0 }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0 20px 20px', alignItems: 'center' }}>
            <div style={{ color: 'var(--text-dim)', fontSize: '0.7rem', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span>RESOLUTION: {resolution.width}x{resolution.height}</span>
              <span>DPR: {window.devicePixelRatio}</span>
            </div>
            {duration > 0 && (
              <div style={{
                background: 'rgba(139, 92, 246, 0.1)',
                padding: '4px 12px',
                borderRadius: 20,
                border: '1px solid var(--accent-primary)',
                color: 'var(--accent-primary)',
                fontSize: '0.7rem',
                fontWeight: 'bold'
              }}>
                AUDIO BUFFER: {duration.toFixed(2)}s
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar Controls */}
        <div className="controls-section" style={{ width: 320, borderLeft: '1px solid var(--border-color)', background: 'rgba(10, 10, 15, 0.5)', overflowY: 'auto' }}>
          <div className="card animate-fade">
            <h3 className="section-title"><Layers size={14} style={{ marginRight: 8 }} />
              {selectedSegmentIndices.length > 0 ? `Selection (${selectedSegmentIndices.length})` : 'Global Style'}
            </h3>
            <select
              className="input-field"
              value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].style : visualStyle}
              onChange={(e) => updateSegmentStyle(e.target.value as any)}
            >
              <option value="bars">Bars</option>
              <option value="wave">Wave</option>
              <option value="particles">Particles</option>
            </select>

            {selectedSegmentIndices.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button
                  className="btn-secondary"
                  style={{ flex: 1, fontSize: '0.7rem' }}
                  onClick={splitSegmentManual}
                  disabled={selectedSegmentIndices.length !== 1}
                >
                  <Scissors size={12} /> Split
                </button>
                <button
                  onClick={() => setSelectedSegmentIndices([])}
                  style={{ flex: 1, fontSize: '0.7rem', borderRadius: 8, border: '1px solid var(--border-color)', background: 'transparent', color: '#fff', cursor: 'pointer' }}
                >
                  Deselect
                </button>
              </div>
            )}
          </div>

          <div className="card animate-fade" style={{ animationDelay: '0.1s' }}>
            <h3 className="section-title"><Settings size={14} style={{ marginRight: 8 }} /> Style Parameters</h3>

            {/* Dynamic Params based on active style */}
            {(selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].style : visualStyle) === 'bars' && (
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label>Bar Count</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.count : globalParams.bars.count}
                  </span>
                </div>
                <input
                  type="range" min="6" max="128" step="1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.count : globalParams.bars.count}
                  onChange={e => updateParam('bars', 'count', Number(e.target.value))}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Spacing</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.spacing : globalParams.bars.spacing}
                  </span>
                </div>
                <input
                  type="range" min="0" max="20" step="1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.spacing : globalParams.bars.spacing}
                  onChange={e => updateParam('bars', 'spacing', Number(e.target.value))}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Scale</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.scale : globalParams.bars.scale}x
                  </span>
                </div>
                <input
                  type="range" min="0.1" max="5" step="0.1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.scale : globalParams.bars.scale}
                  onChange={e => updateParam('bars', 'scale', Number(e.target.value))}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Offset Target</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.offset : globalParams.bars.offset}
                  </span>
                </div>
                <input
                  type="range" min="-1" max="1" step="0.05"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.offset : globalParams.bars.offset}
                  onChange={e => updateParam('bars', 'offset', Number(e.target.value))}
                />

                <div style={{ marginTop: 16 }}>
                  <label style={{ display: 'block', marginBottom: 8, fontSize: '0.75rem' }}><Palette size={12} style={{ marginRight: 6 }} /> Color Gradient</label>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: '0.6rem', color: 'var(--text-dim)' }}>Start</label>
                      <input
                        type="color"
                        value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.color1 : globalParams.bars.color1}
                        onChange={e => updateParam('bars', 'color1', e.target.value)}
                        style={{ width: '100%', height: 30, padding: 0, border: 'none', background: 'transparent' }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: '0.6rem', color: 'var(--text-dim)' }}>End</label>
                      <input
                        type="color"
                        value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.color2 : globalParams.bars.color2}
                        onChange={e => updateParam('bars', 'color2', e.target.value)}
                        style={{ width: '100%', height: 30, padding: 0, border: 'none', background: 'transparent' }}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Horizontal Symmetric</label>
                  <input
                    type="checkbox"
                    checked={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.symmetric : globalParams.bars.symmetric}
                    onChange={e => updateParam('bars', 'symmetric', e.target.checked)}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Vertical Symmetric</label>
                  <input
                    type="checkbox"
                    checked={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.bars.verticalSymmetric : globalParams.bars.verticalSymmetric}
                    onChange={e => updateParam('bars', 'verticalSymmetric', e.target.checked)}
                  />
                </div>
              </div>
            )}

            {(selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].style : visualStyle) === 'wave' && (
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label>Thickness</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.wave.thickness : globalParams.wave.thickness}px
                  </span>
                </div>
                <input
                  type="range" min="1" max="20" step="1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.wave.thickness : globalParams.wave.thickness}
                  onChange={e => updateParam('wave', 'thickness', Number(e.target.value))}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Amplitude</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.wave.amplitude : globalParams.wave.amplitude}x
                  </span>
                </div>
                <input
                  type="range" min="0.1" max="3" step="0.1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.wave.amplitude : globalParams.wave.amplitude}
                  onChange={e => updateParam('wave', 'amplitude', Number(e.target.value))}
                />

                <div style={{ marginTop: 16 }}>
                  <label style={{ display: 'block', marginBottom: 8, fontSize: '0.75rem' }}><Palette size={12} style={{ marginRight: 6 }} /> Wave Color</label>
                  <input
                    type="color"
                    value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.wave.color : globalParams.wave.color}
                    onChange={e => updateParam('wave', 'color', e.target.value)}
                    style={{ width: '100%', height: 30, padding: 0, border: 'none', background: 'transparent' }}
                  />
                </div>
              </div>
            )}

            {(selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].style : visualStyle) === 'particles' && (
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label>Particle Count</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.particles.count : globalParams.particles.count}
                  </span>
                </div>
                <input
                  type="range" min="10" max="200" step="10"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.particles.count : globalParams.particles.count}
                  onChange={e => updateParam('particles', 'count', Number(e.target.value))}
                />

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
                  <label>Reactivity</label>
                  <span style={{ fontSize: '0.7rem', color: 'var(--accent-primary)' }}>
                    {selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.particles.reactivity : globalParams.particles.reactivity}x
                  </span>
                </div>
                <input
                  type="range" min="0.1" max="5" step="0.1"
                  value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.particles.reactivity : globalParams.particles.reactivity}
                  onChange={e => updateParam('particles', 'reactivity', Number(e.target.value))}
                />

                <div style={{ marginTop: 16 }}>
                  <label style={{ display: 'block', marginBottom: 8, fontSize: '0.75rem' }}><Palette size={12} style={{ marginRight: 6 }} /> Particle Color</label>
                  <input
                    type="color"
                    value={selectedSegmentIndices.length > 0 ? segments[selectedSegmentIndices[0]].params.particles.color : globalParams.particles.color}
                    onChange={e => updateParam('particles', 'color', e.target.value)}
                    style={{ width: '100%', height: 30, padding: 0, border: 'none', background: 'transparent' }}
                  />
                  <p style={{ fontSize: '0.6rem', color: 'var(--text-dim)', marginTop: 4 }}>Color overlays the default nebula palette.</p>
                </div>
              </div>
            )}
          </div>

          <div style={{ padding: '0 20px 24px', marginTop: 'auto' }}>
            <button className="btn-primary" style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <Download size={18} /> Render Project
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Timeline Section */}
      <div className="timeline-section" style={{ background: '#0a0a0f', borderTop: '1px solid var(--border-color)', padding: '16px 24px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <button className="btn-primary"
            style={{ borderRadius: '50%', width: 44, height: 44, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
            onClick={togglePlayback}
          >
            {isPlaying ? <Pause size={24} /> : <Play size={24} />}
          </button>

          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn-secondary" style={{ padding: '4px 12px', fontSize: '0.75rem' }} onClick={() => { audioEngine.play(0); setIsPlaying(true); }}>
                  <SkipBack size={14} style={{ marginRight: 6 }} /> Start
                </button>
                <button className="btn-secondary" style={{ padding: '4px 12px', fontSize: '0.75rem' }} onClick={() => {
                  if (selectedSegmentIndices.length > 0) {
                    audioEngine.play(segments[Math.min(...selectedSegmentIndices)].start);
                    setIsPlaying(true);
                  }
                }}>
                  <PlayCircle size={14} style={{ marginRight: 6 }} /> Seg Start
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'rgba(255,255,255,0.05)', padding: '4px 12px', borderRadius: 20 }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 'bold', fontFamily: 'monospace', width: 40 }}>{formatTime(currentTime)}</span>
                <div style={{ width: 1, height: 12, background: 'var(--border-color)' }} />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)', fontFamily: 'monospace', width: 40 }}>{formatTime(duration)}</span>
              </div>

              {selectedSegmentIndices.length > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,0.3)', padding: '4px 12px', borderRadius: 8, border: '1px solid var(--border-color)' }}>
                  <Scissors size={14} style={{ color: 'var(--text-dim)' }} />
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Segment Tools:</span>
                  <button
                    className="btn-secondary"
                    style={{ padding: '4px 12px', fontSize: '0.75rem', display: 'flex', alignItems: 'center' }}
                    onClick={splitSegmentManual}
                    disabled={selectedSegmentIndices.length !== 1}
                  >
                    <Scissors size={12} style={{ marginRight: 6 }} /> Split at Playhead
                  </button>
                  <button
                    className="btn-secondary"
                    style={{ padding: '4px 12px', fontSize: '0.75rem', display: 'flex', alignItems: 'center' }}
                    onClick={splitSegmentAuto}
                    disabled={selectedSegmentIndices.length !== 1}
                  >
                    <Split size={12} style={{ marginRight: 6 }} /> Auto Sub-divide
                  </button>
                  {selectedSegmentIndices.length !== 1 && (
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-dim)' }}>Select 1 segment to split</span>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ZoomOut size={16} style={{ color: 'var(--text-dim)' }} />
                <input
                  type="range" min="1" max="10" step="0.5"
                  value={zoom}
                  onChange={e => setZoom(Number(e.target.value))}
                  style={{ width: 120 }}
                />
                <ZoomIn size={16} style={{ color: 'var(--text-dim)' }} />
              </div>
            </div>

            <div style={{
              overflowX: 'auto',
              background: 'rgba(0,0,0,0.5)',
              borderRadius: 12,
              border: '1px solid var(--border-color)',
              boxShadow: 'inset 0 2px 10px rgba(0,0,0,0.5)'
            }}>
              <div
                ref={timelineRef}
                style={{
                  height: 80,
                  width: `${100 * zoom}%`,
                  minWidth: '100%',
                  position: 'relative',
                  cursor: 'pointer',
                  paddingTop: 24
                }}>
                {/* Ruler */}
                <div
                  style={{
                    height: 24,
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    borderBottom: '1px solid rgba(255,255,255,0.1)',
                  }}
                  onClick={handleRulerClick}
                >
                  {duration > 0 && Array.from({ length: Math.ceil(duration) + 1 }).map((_, i) => (
                    <div key={i} style={{
                      position: 'absolute',
                      left: `${(i / duration) * 100}%`,
                      bottom: 0,
                      width: 1,
                      height: i % 5 === 0 ? 10 : 5,
                      background: i % 5 === 0 ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.2)'
                    }}>
                      {i % 5 === 0 && (
                        <span style={{
                          position: 'absolute',
                          bottom: 12,
                          left: -10,
                          fontSize: '0.6rem',
                          color: 'var(--text-dim)',
                          fontFamily: 'monospace'
                        }}>
                          {formatTime(i)}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Waveform Area */}
                <div style={{ position: 'relative', height: 40, marginTop: 8, overflow: 'hidden' }}>
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', opacity: 0.3 }}>
                    {waveform.map((peak, i) => (
                      <div key={i} style={{
                        flex: 1,
                        height: `${peak * 100}%`,
                        background: 'var(--text-dim)',
                        marginRight: 1
                      }} />
                    ))}
                  </div>

                  {/* Beat Markers (Subtle) */}
                  {beats.map((beat: number, i: number) => (
                    <div key={i} style={{
                      position: 'absolute',
                      left: `${(beat / duration) * 100}%`,
                      width: 1,
                      height: '100%',
                      background: 'rgba(255, 255, 255, 0.05)',
                      zIndex: 2
                    }} />
                  ))}

                  {/* Segments UI */}
                  {segments.map((seg, i) => (
                    <div
                      key={i}
                      onClick={(e) => handleSegmentClick(i, e)}
                      style={{
                        position: 'absolute',
                        left: `${(seg.start / duration) * 100}%`,
                        width: `${((seg.end - seg.start) / duration) * 100}%`,
                        height: '100%',
                        borderRight: '1px solid rgba(255,255,255,0.2)',
                        background: selectedSegmentIndices.includes(i) ? 'rgba(139, 92, 246, 0.4)' : 'rgba(255,255,255,0.05)',
                        cursor: 'pointer',
                        zIndex: 8,
                        boxSizing: 'border-box',
                        borderBottom: selectedSegmentIndices.includes(i) ? '2px solid var(--accent-primary)' : 'none',
                        transition: 'all 0.2s'
                      }}
                    >
                      <div style={{
                        position: 'absolute',
                        top: 4,
                        left: 6,
                        fontSize: '0.55rem',
                        fontWeight: 'bold',
                        color: selectedSegmentIndices.includes(i) ? '#fff' : 'rgba(255,255,255,0.4)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.5px'
                      }}>
                        {seg.style}
                      </div>
                    </div>
                  ))}

                  {/* Playhead */}
                  <div
                    ref={playheadRef}
                    style={{
                      position: 'absolute',
                      top: -32,
                      bottom: 0,
                      left: '0%',
                      width: 2,
                      background: 'var(--accent-secondary)',
                      zIndex: 15,
                      boxShadow: '0 0 15px var(--accent-secondary)',
                      pointerEvents: 'none'
                    }}
                  />

                  {/* Rendering Selection Region */}
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${(selection.start / duration) * 100}%`,
                    width: `${((selection.end - selection.start) / duration) * 100}%`,
                    background: 'rgba(139, 92, 246, 0.1)',
                    borderRight: '2px solid var(--accent-primary)',
                    borderLeft: '2px solid var(--accent-primary)',
                    zIndex: 5
                  }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;
