"use client";

import React from "react";
import { Mic, Square } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { cn } from "@/lib/utils";

interface VoiceInputProps {
  startLabel?: string;
  stopLabel?: string;
  isListening?: boolean;
  onStart?: () => void;
  onStop?: () => void;
  onToggle?: () => void;
  disabled?: boolean;
}

export function VoiceInput({
  className,
  isListening,
  onStart,
  onStop,
  onToggle,
  disabled = false,
  startLabel = "Start recording",
  stopLabel = "Stop recording",
}: React.ComponentProps<"div"> & VoiceInputProps) {
  const [internalListening, setInternalListening] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const listening = typeof isListening === "boolean" ? isListening : internalListening;
  const previousRef = React.useRef(listening);

  React.useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | undefined;

    if (listening) {
      if (!previousRef.current) onStart?.();
      intervalId = setInterval(() => {
        setTime((t) => t + 1);
      }, 1000);
    } else {
      if (previousRef.current) onStop?.();
      setTime(0);
    }

    previousRef.current = listening;
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [listening, onStart, onStop]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const onClickHandler = () => {
    if (disabled) return;
    if (onToggle) {
      onToggle();
      return;
    }
    setInternalListening((current) => !current);
  };

  return (
    <div className={cn("flex flex-col items-center justify-center", className)}>
      <motion.button
        type="button"
        className="voice-input-shell flex cursor-pointer items-center justify-center rounded-full border p-2"
        layout
        transition={{ layout: { duration: 0.4 } }}
        disabled={disabled}
        onClick={onClickHandler}
        aria-label={listening ? stopLabel : startLabel}
      >
        <div className="flex h-6 w-6 items-center justify-center">
          {listening ? (
            <motion.div
              key="stop-recording"
              initial={{ scale: 0.5, rotate: -90, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0.5, rotate: 90, opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
            >
              <Square fill="currentColor" strokeWidth={2.8} />
            </motion.div>
          ) : (
            <motion.div
              key="start-recording"
              initial={{ scale: 0.7, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <Mic />
            </motion.div>
          )}
        </div>
        <AnimatePresence mode="wait">
          {listening && (
            <motion.div
              initial={{ opacity: 0, width: 0, marginLeft: 0 }}
              animate={{ opacity: 1, width: "auto", marginLeft: 8 }}
              exit={{ opacity: 0, width: 0, marginLeft: 0 }}
              transition={{ duration: 0.4 }}
              className="flex items-center justify-center gap-2 overflow-hidden"
            >
              <div className="flex items-center justify-center gap-0.5">
                {[...Array(12)].map((_, i) => (
                  <motion.div
                    key={i}
                    className="w-0.5 rounded-full bg-primary"
                    initial={{ height: 2 }}
                    animate={{ height: listening ? [2, 3 + Math.random() * 10, 3 + Math.random() * 5, 2] : 2 }}
                    transition={{
                      duration: listening ? 1 : 0.3,
                      repeat: listening ? Infinity : 0,
                      delay: listening ? i * 0.05 : 0,
                      ease: "easeInOut",
                    }}
                  />
                ))}
              </div>
              <div className="w-10 text-center text-xs text-muted-foreground">{formatTime(time)}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
