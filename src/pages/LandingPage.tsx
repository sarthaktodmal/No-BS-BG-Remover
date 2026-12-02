import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Clipboard,
  Command,
  Crop,
  Droplet,
  Eraser,
  ImagePlus,
  Loader2,
  Moon,
  Sparkles,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { useImage } from '../context/ImageContext';
import { SAMPLE_ASSETS } from '../utils/samples';
import './LandingPage.css';

export function LandingPage() {
  const navigate = useNavigate();
  const { loadFile, loadSample, isLoading, error, clearError } = useImage();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [activeSampleIndex, setActiveSampleIndex] = useState(0);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const activeSample = SAMPLE_ASSETS[activeSampleIndex];

  const handleSelectedFile = useCallback(
    async (file: File) => {
      try {
        await loadFile(file);
        navigate('/editor');
      } catch {
        // Error state is handled in ImageContext
      }
    },
    [loadFile, navigate]
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleSelectedFile(file);
    }
    event.target.value = '';
  };

  const triggerFilePicker = () => {
    if (!isLoading) {
      fileInputRef.current?.click();
    }
  };

  const handlePasteButton = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    setPasteFeedback(null);

    if (!navigator.clipboard?.read) {
      setPasteFeedback('Press Ctrl+V / ⌘V to paste an image');
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split('/')[1] || 'png';
          const file = new File([blob], `pasted-image.${ext}`, { type: imageType });
          await handleSelectedFile(file);
          return;
        }
      }
      setPasteFeedback('No image found in clipboard');
    } catch {
      setPasteFeedback('Press Ctrl+V / ⌘V anywhere to paste');
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleSelectedFile(file);
    }
  };

  const handleOpenSample = async (dataUrl: string, filename: string) => {
    if (isLoading) return;
    try {
      await loadSample(dataUrl, filename);
      navigate('/editor');
    } catch {
      // Handled in context
    }
  };

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            void handleSelectedFile(pastedFile);
            break;
          }
        }
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handleSelectedFile]);

  return (
    <div className="landing-page">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <a href="#top" className="brand-link" onClick={(e) => e.preventDefault()}>
            <BrandMark size={24} />
            <span className="brand-name">No-BS BG Remover</span>
          </a>

          <div className="nav-actions">
            <span className="nav-kbd-hint" aria-label="Keyboard paste shortcut">
              <Command size={12} />
              <span>V to paste</span>
            </span>
            <button
              type="button"
              className="ios-btn ios-btn-primary nav-cta"
              onClick={triggerFilePicker}
              disabled={isLoading}
            >
              Open Photo
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="landing-main">
        <section className="hero-grid animate-enter">
          {/* Left Column: Headline + iOS Image Insertion Sheet */}
          <div className="hero-left">
            <h1 className="hero-title">
              Manual background removal,{' '}
              <span className="hero-title-highlight">full control and zero guesswork.</span>
            </h1>

            <p className="hero-subtitle">
              Remove backgrounds locally with pixel-exact Erase &amp; Restore brushes, reverse
              flood-fill Color Drop, fringe smoothing, and lossless PNG export.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleInputChange}
              aria-label="Insert image file"
              style={{ display: 'none' }}
            />

            <div
              role="button"
              tabIndex={0}
              aria-label="Insert an image by clicking or dropping a file"
              className={`insert-sheet${isDragging ? ' is-dragging' : ''}${isLoading ? ' is-loading' : ''}`}
              onClick={triggerFilePicker}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  triggerFilePicker();
                }
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <div className="insert-drop-well">
                <div className="insert-icon-badge">
                  {isLoading ? (
                    <Loader2 size={19} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <ImagePlus size={19} strokeWidth={1.8} />
                  )}
                </div>
                <div className="insert-copy">
                  <span className="insert-heading">
                    {isLoading
                      ? 'Loading image…'
                      : isDragging
                        ? 'Drop to open in editor'
                        : 'Insert an image'}
                  </span>
                  <span className="insert-hint">
                    Drag & drop PNG, JPG, WEBP, or SVG
                  </span>
                </div>
              </div>

              <div className="insert-actions-row">
                <button
                  type="button"
                  className="ios-btn ios-btn-primary insert-browse-btn"
                  disabled={isLoading}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerFilePicker();
                  }}
                >
                  <Upload size={15} strokeWidth={2} />
                  <span>Browse Files</span>
                </button>
                <button
                  type="button"
                  className="ios-btn ios-btn-secondary insert-paste-btn"
                  disabled={isLoading}
                  onClick={handlePasteButton}
                >
                  <Clipboard size={14} strokeWidth={1.9} />
                  <span>Paste</span>
                </button>
              </div>
            </div>

            {pasteFeedback && <span className="insert-footnote">{pasteFeedback}</span>}

            {error && (
              <div className="insert-error" role="alert">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={clearError}
                  aria-label="Dismiss error"
                  style={{ color: '#ffffff', display: 'flex' }}
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <span className="insert-footnote">
              Your image never leaves this computer.
            </span>
          </div>

          {/* Right Column: Interactive iOS Viewport Showcase */}
          <div className="showcase-shell" aria-label="Interactive sample showcase">
            <div className="showcase-stage checkerboard-light">
              <div className="showcase-floating-bar">
                <span className="showcase-pill">{activeSample.filename}</span>
                <span className="showcase-pill showcase-pill-muted tabular-nums">800 × 800</span>
              </div>

              <img
                src={activeSample.dataUrl}
                alt={activeSample.label}
                className="showcase-image"
                draggable={false}
              />

              <button
                type="button"
                className="ios-btn ios-btn-primary showcase-open-btn"
                disabled={isLoading}
                onClick={() =>
                  void handleOpenSample(activeSample.dataUrl, activeSample.filename)
                }
              >
                <span>Open in Editor</span>
                <ArrowUpRight size={14} strokeWidth={2} />
              </button>
            </div>

            <div className="showcase-dock" role="tablist" aria-label="Sample presets">
              {SAMPLE_ASSETS.map((sample, index) => (
                <button
                  key={sample.id}
                  type="button"
                  role="tab"
                  aria-selected={index === activeSampleIndex}
                  className={`dock-sample-btn${index === activeSampleIndex ? ' is-selected' : ''}`}
                  onMouseEnter={() => setActiveSampleIndex(index)}
                  onFocus={() => setActiveSampleIndex(index)}
                  onClick={() => void handleOpenSample(sample.dataUrl, sample.filename)}
                  title={`Open ${sample.filename} in editor`}
                >
                  <span className="dock-sample-thumb checkerboard-light">
                    <img src={sample.dataUrl} alt="" />
                  </span>
                  <span className="dock-sample-label">{sample.label}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Feature List */}
        <section className="features-section" aria-label="Editor features">
          <div className="features-header">
            <h2 className="features-heading">Built for clean, manual cutouts</h2>
          </div>

          <div className="features-grid">
            <article className="feature-card">
              <span className="spec-icon">
                <Eraser size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Erase &amp; Restore Brushes</h3>
                <p className="spec-desc">
                  Paint away backgrounds down to 1px or restore exact original pixels anytime with
                  size and softness controls.
                </p>
              </div>
            </article>

            <article className="feature-card">
              <span className="spec-icon">
                <Droplet size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Color Drop (Flood Erase)</h3>
                <p className="spec-desc">
                  Click any color region to remove connected matching pixels in one pass using
                  tolerance and edge feathering.
                </p>
              </div>
            </article>

            <article className="feature-card">
              <span className="spec-icon">
                <Sparkles size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Smooth Edge Brush</h3>
                <p className="spec-desc">
                  Strip whitish halos and uneven edge remnants cleanly without ever affecting
                  transparent pixels.
                </p>
              </div>
            </article>

            <article className="feature-card">
              <span className="spec-icon">
                <Crop size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Aspect-Safe Cropping</h3>
                <p className="spec-desc">
                  Crop freely or lock to Original, 1:1, 4:3, or 16:9 ratios while preserving native
                  pixel sharpness.
                </p>
              </div>
            </article>

            <article className="feature-card">
              <span className="spec-icon">
                <ZoomIn size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Single-Pixel Zoom &amp; Pan</h3>
                <p className="spec-desc">
                  Scroll to zoom right down to a single pixel under your cursor and hold middle
                  mouse to pan across the canvas.
                </p>
              </div>
            </article>

            <article className="feature-card">
              <span className="spec-icon">
                <Moon size={16} strokeWidth={1.8} />
              </span>
              <div className="spec-text">
                <h3 className="spec-title">Black Residue Preview &amp; PNG</h3>
                <p className="spec-desc">
                  Switch transparent areas to solid black to catch leftover specks, then export a
                  lossless transparent PNG.
                </p>
              </div>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}
