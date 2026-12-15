import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { useListBodyParts } from '@workspace/api-client-react';

interface HumanBodyDiagramProps {
  selectedParts: string[];
  onPartSelect?: (part: string) => void;
  readOnly?: boolean;
}

// Map logical region IDs to SVG paths
// We will draw a simplified body schema and overlay clickable regions.
// This is a specialized Rheumatology schema focusing on joints.

export function HumanBodyDiagram({ selectedParts, onPartSelect, readOnly = false }: HumanBodyDiagramProps) {
  const [view, setView] = useState<'front' | 'back'>('front');
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);

  const { data: bodyPartsData } = useListBodyParts();

  const handlePartClick = (partId: string) => {
    if (readOnly || !onPartSelect) return;
    
    // Determine if selecting or deselecting
    const isSelected = selectedParts.includes(partId);
    if (isSelected) {
      // For single toggle, caller handles array logic.
      onPartSelect(partId);
    } else {
      onPartSelect(partId);
    }
  };

  const isSelected = (id: string) => selectedParts.includes(id);

  // Get part info for tooltip
  const getPartInfo = (id: string) => {
    if (!bodyPartsData) return { commonName: id, medicalTerm: id };
    const part = bodyPartsData.find((p) => p.id.toString() === id || p.commonName.toLowerCase().replace(/\s+/g, '-') === id);
    if (part) return part;
    
    // Fallback for hardcoded mapping
    const mappings: Record<string, {commonName: string, medicalTerm: string}> = {
      'r-shoulder': { commonName: 'Right Shoulder', medicalTerm: 'Glenohumeral joint' },
      'l-shoulder': { commonName: 'Left Shoulder', medicalTerm: 'Glenohumeral joint' },
      'r-elbow': { commonName: 'Right Elbow', medicalTerm: 'Cubital joint' },
      'l-elbow': { commonName: 'Left Elbow', medicalTerm: 'Cubital joint' },
      'r-wrist': { commonName: 'Right Wrist', medicalTerm: 'Radiocarpal joint' },
      'l-wrist': { commonName: 'Left Wrist', medicalTerm: 'Radiocarpal joint' },
      'r-hand': { commonName: 'Right Hand', medicalTerm: 'MCP/PIP/DIP joints' },
      'l-hand': { commonName: 'Left Hand', medicalTerm: 'MCP/PIP/DIP joints' },
      'r-hip': { commonName: 'Right Hip', medicalTerm: 'Coxofemoral joint' },
      'l-hip': { commonName: 'Left Hip', medicalTerm: 'Coxofemoral joint' },
      'r-knee': { commonName: 'Right Knee', medicalTerm: 'Tibiofemoral joint/Patella' },
      'l-knee': { commonName: 'Left Knee', medicalTerm: 'Tibiofemoral joint/Patella' },
      'r-ankle': { commonName: 'Right Ankle', medicalTerm: 'Talocrural joint' },
      'l-ankle': { commonName: 'Left Ankle', medicalTerm: 'Talocrural joint' },
      'r-foot': { commonName: 'Right Foot', medicalTerm: 'MTP joints' },
      'l-foot': { commonName: 'Left Foot', medicalTerm: 'MTP joints' },
      'c-spine': { commonName: 'Cervical Spine', medicalTerm: 'C1-C7' },
      't-spine': { commonName: 'Thoracic Spine', medicalTerm: 'T1-T12' },
      'l-spine': { commonName: 'Lumbar Spine', medicalTerm: 'L1-L5' },
      'si-joint': { commonName: 'Sacroiliac Joints', medicalTerm: 'SI Joints' },
      'tmj': { commonName: 'Jaw', medicalTerm: 'Temporomandibular Joint' },
    };
    return mappings[id] || { commonName: id, medicalTerm: id };
  };

  const JointCircle = ({ id, cx, cy, side }: { id: string; cx: number; cy: number; side: 'front' | 'back' | 'both' }) => {
    if (side !== 'both' && side !== view) return null;
    const selected = isSelected(id);
    const hovered = hoveredPart === id;
    
    return (
      <circle
        cx={cx}
        cy={cy}
        r={8}
        className={cn(
          "transition-all duration-200 cursor-pointer stroke-2",
          selected ? "fill-destructive stroke-destructive/20" : "fill-primary/20 stroke-primary",
          hovered && !selected ? "fill-primary/50 scale-125" : "",
          hovered && selected ? "scale-125" : "",
          readOnly ? "cursor-default" : ""
        )}
        onClick={() => handlePartClick(id)}
        onMouseEnter={() => setHoveredPart(id)}
        onMouseLeave={() => setHoveredPart(null)}
      />
    );
  };

  return (
    <div className="relative flex flex-col items-center bg-muted/30 rounded-xl p-4 border border-border overflow-hidden">
      <div className="flex gap-2 mb-4 p-1 bg-background border border-border rounded-lg shadow-sm">
        <button
          onClick={() => setView('front')}
          className={cn("px-4 py-1.5 text-sm font-medium rounded-md transition-colors", view === 'front' ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          Front
        </button>
        <button
          onClick={() => setView('back')}
          className={cn("px-4 py-1.5 text-sm font-medium rounded-md transition-colors", view === 'back' ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          Back
        </button>
      </div>

      <div className="relative w-64 h-[400px]">
        {/* Silhouette SVG */}
        <svg viewBox="0 0 200 400" className="w-full h-full drop-shadow-md">
          <defs>
            <linearGradient id="bodyGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--muted))" />
              <stop offset="100%" stopColor="hsl(var(--border))" />
            </linearGradient>
          </defs>
          
          {/* Very basic silhouette based on view */}
          {view === 'front' ? (
            <path 
              d="M100 20 C115 20 125 35 120 50 C115 65 110 70 120 75 C140 85 160 100 160 130 L170 190 C175 220 180 240 180 260 C180 270 170 270 165 260 L150 200 L135 220 L135 370 C135 390 115 390 115 370 L115 250 L100 250 L85 370 C85 390 65 390 65 370 L65 220 L50 200 L35 260 C30 270 20 270 20 260 C20 240 25 220 30 190 L40 130 C40 100 60 85 80 75 C90 70 85 65 80 50 C75 35 85 20 100 20 Z" 
              fill="url(#bodyGradient)" 
              stroke="hsl(var(--border))" 
              strokeWidth="2"
            />
          ) : (
            <path 
              d="M100 20 C115 20 125 35 120 50 C115 65 110 70 120 75 C140 85 160 100 160 130 L170 190 C175 220 180 240 180 260 C180 270 170 270 165 260 L150 200 L135 220 L135 370 C135 390 115 390 115 370 L115 250 L100 250 L85 370 C85 390 65 390 65 370 L65 220 L50 200 L35 260 C30 270 20 270 20 260 C20 240 25 220 30 190 L40 130 C40 100 60 85 80 75 C90 70 85 65 80 50 C75 35 85 20 100 20 Z" 
              fill="url(#bodyGradient)" 
              stroke="hsl(var(--border))" 
              strokeWidth="2"
            />
          )}

          {/* Spine for back view */}
          {view === 'back' && (
            <path d="M100 60 L100 220" stroke="hsl(var(--border))" strokeWidth="2" strokeDasharray="4 4" />
          )}

          {/* Joints */}
          <JointCircle id="tmj" cx={110} cy={45} side="front" />
          <JointCircle id="tmj" cx={90} cy={45} side="front" />
          
          <JointCircle id="c-spine" cx={100} cy={60} side="back" />
          <JointCircle id="t-spine" cx={100} cy={120} side="back" />
          <JointCircle id="l-spine" cx={100} cy={180} side="back" />
          <JointCircle id="si-joint" cx={100} cy={210} side="back" />

          {/* Shoulders */}
          <JointCircle id="r-shoulder" cx={60} cy={95} side="both" />
          <JointCircle id="l-shoulder" cx={140} cy={95} side="both" />
          
          {/* Elbows */}
          <JointCircle id="r-elbow" cx={45} cy={150} side="both" />
          <JointCircle id="l-elbow" cx={155} cy={150} side="both" />

          {/* Wrists */}
          <JointCircle id="r-wrist" cx={35} cy={200} side="both" />
          <JointCircle id="l-wrist" cx={165} cy={200} side="both" />

          {/* Hands */}
          <JointCircle id="r-hand" cx={25} cy={240} side="both" />
          <JointCircle id="l-hand" cx={175} cy={240} side="both" />

          {/* Hips */}
          <JointCircle id="r-hip" cx={75} cy={220} side="front" />
          <JointCircle id="l-hip" cx={125} cy={220} side="front" />

          {/* Knees */}
          <JointCircle id="r-knee" cx={75} cy={290} side="front" />
          <JointCircle id="l-knee" cx={125} cy={290} side="front" />

          {/* Ankles */}
          <JointCircle id="r-ankle" cx={75} cy={360} side="front" />
          <JointCircle id="l-ankle" cx={125} cy={360} side="front" />

          {/* Feet */}
          <JointCircle id="r-foot" cx={75} cy={380} side="front" />
          <JointCircle id="l-foot" cx={125} cy={380} side="front" />
        </svg>

        {/* Tooltip */}
        {hoveredPart && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-popover text-popover-foreground px-3 py-2 rounded-lg shadow-lg border border-border text-sm w-48 text-center pointer-events-none z-10 animate-in fade-in zoom-in-95 duration-200">
            <p className="font-semibold">{getPartInfo(hoveredPart).commonName}</p>
            <p className="text-xs text-muted-foreground">{getPartInfo(hoveredPart).medicalTerm}</p>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 justify-center w-full">
        {selectedParts.length === 0 && (
          <span className="text-sm text-muted-foreground">No areas selected</span>
        )}
        {selectedParts.map(part => {
          const info = getPartInfo(part);
          return (
            <span key={part} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-destructive/10 text-destructive border border-destructive/20">
              {info.commonName}
              {!readOnly && (
                <button onClick={() => handlePartClick(part)} className="hover:bg-destructive/20 rounded-full p-0.5 transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
