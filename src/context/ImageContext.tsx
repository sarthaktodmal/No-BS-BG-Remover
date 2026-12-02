import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { LoadedImage } from '../types/image';

interface ImageContextValue {
  image: LoadedImage | null;
  isLoading: boolean;
  error: string | null;
  loadFile: (file: File) => Promise<LoadedImage>;
  loadSample: (dataUrl: string, name: string) => Promise<LoadedImage>;
  clearImage: () => void;
  clearError: () => void;
}

const ImageContext = createContext<ImageContextValue | undefined>(undefined);

function decodeImageUrl(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
      });
    };
    img.onerror = () => {
      reject(new Error('Unable to decode this image file.'));
    };
    img.src = url;
  });
}

export function ImageProvider({ children }: { children: React.ReactNode }) {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const revokePreviousUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokePreviousUrl();
    };
  }, [revokePreviousUrl]);

  const loadFile = useCallback(
    async (file: File): Promise<LoadedImage> => {
      setError(null);
      if (!file.type.startsWith('image/')) {
        const message = 'Please choose a valid image file (PNG, JPG, WEBP, SVG).';
        setError(message);
        throw new Error(message);
      }

      setIsLoading(true);
      const nextUrl = URL.createObjectURL(file);

      try {
        const { width, height } = await decodeImageUrl(nextUrl);
        revokePreviousUrl();
        objectUrlRef.current = nextUrl;

        const loaded: LoadedImage = {
          url: nextUrl,
          name: file.name || 'untitled-image.png',
          size: file.size,
          type: file.type,
          width,
          height,
        };
        setImage(loaded);
        return loaded;
      } catch (err) {
        URL.revokeObjectURL(nextUrl);
        const message = err instanceof Error ? err.message : 'Failed to load image.';
        setError(message);
        throw new Error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [revokePreviousUrl]
  );

  const loadSample = useCallback(
    async (dataUrl: string, name: string): Promise<LoadedImage> => {
      setError(null);
      setIsLoading(true);
      try {
        const { width, height } = await decodeImageUrl(dataUrl);
        revokePreviousUrl();

        const approxBytes = Math.round((dataUrl.length * 3) / 4);
        const loaded: LoadedImage = {
          url: dataUrl,
          name,
          size: approxBytes,
          type: 'image/svg+xml',
          width,
          height,
        };
        setImage(loaded);
        return loaded;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load sample.';
        setError(message);
        throw new Error(message);
      } finally {
        setIsLoading(false);
      }
    },
    [revokePreviousUrl]
  );

  const clearImage = useCallback(() => {
    revokePreviousUrl();
    setImage(null);
    setError(null);
  }, [revokePreviousUrl]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return (
    <ImageContext.Provider
      value={{
        image,
        isLoading,
        error,
        loadFile,
        loadSample,
        clearImage,
        clearError,
      }}
    >
      {children}
    </ImageContext.Provider>
  );
}

export function useImage(): ImageContextValue {
  const ctx = useContext(ImageContext);
  if (!ctx) {
    throw new Error('useImage must be used within an ImageProvider');
  }
  return ctx;
}
