import React from 'react';
import {
  Layers,
  Scissors,
  FileArchive,
  RotateCw,
  LayoutGrid,
  Stamp,
  Hash,
  Lock,
  Unlock,
  ImagePlus,
  FileImage,
  FileText,
  Presentation,
  FileSpreadsheet,
  FileCode,
  PenTool,
  Wrench,
  Shield,
  Camera,
  FileSearch,
  GitCompare,
  EyeOff,
  Crop,
  Trash2,
  FileOutput,
  ArrowUpDown,
  Grid,
  Contrast,
  Minimize2,
  AlignJustify,
  Moon,
} from 'lucide-react';

interface ToolIconProps {
  name: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
}

const ICON_MAP: Record<string, React.ComponentType<any>> = {
  Layers,
  Scissors,
  FileArchive,
  RotateCw,
  LayoutGrid,
  Stamp,
  Hash,
  Lock,
  Unlock,
  ImagePlus,
  FileImage,
  FileText,
  Presentation,
  FileSpreadsheet,
  FileCode,
  PenTool,
  Wrench,
  Shield,
  Camera,
  FileSearch,
  GitCompare,
  EyeOff,
  Crop,
  Trash2,
  FileOutput,
  ArrowUpDown,
  Grid,
  Contrast,
  Minimize2,
  AlignJustify,
  Moon,
};

export const ToolIcon: React.FC<ToolIconProps> = ({
  name,
  size = 18,
  color = '#4f46e5',
  strokeWidth = 1.8,
  className = '',
}) => {
  const IconComponent = ICON_MAP[name] || Layers;
  return <IconComponent size={size} strokeWidth={strokeWidth} style={{ color }} className={className} />;
};
