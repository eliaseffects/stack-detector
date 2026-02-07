"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

const steps = [
  "Fetching headers",
  "Inspecting scripts",
  "Parsing DOM signatures",
  "Classifying technologies"
];

export default function LoadingSteps() {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentStep((value) => (value + 1) % steps.length);
    }, 900);

    return () => clearInterval(timer);
  }, []);

  const label = useMemo(() => steps[currentStep], [currentStep]);

  return (
    <div className="glass-card flex items-center justify-between gap-4 p-4 text-sm">
      <span className="font-mono uppercase tracking-widest text-ink/60">Live Scan</span>
      <AnimatePresence mode="wait">
        <motion.span
          key={label}
          animate={{ opacity: 1, y: 0 }}
          className="font-medium text-ink"
          exit={{ opacity: 0, y: -6 }}
          initial={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.2 }}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}
