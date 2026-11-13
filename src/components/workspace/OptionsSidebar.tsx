import React, { useRef, useEffect } from 'react';
import { 
  SortAsc, 
  SortDesc, 
  Sliders, 
  Eye, 
  EyeOff,
  FileText,
  Shield,
  Wrench,
  Search,
  GitCompare
} from 'lucide-react';
import { 
  ToolDefinition, 
  SplitOptions, 
  CompressOptions, 
  WatermarkOptions, 
  PageNumberOptions, 
  ProtectOptions, 
  UnlockOptions, 
  JpgToPdfOptions, 
  PdfToJpgOptions,
  SignPdfOptions,
  EditPdfOptions,
  HtmlToPdfOptions,
  RedactOptions,
  CropOptions,
  FlattenOptions,
  HeaderFooterOptions,
  GrayscaleOptions,
  NupOptions,
  RemovePagesOptions,
  ExtractPagesOptions,
  InvertOptions,
} from '../../types/pdf';

interface OptionsSidebarProps {
  tool: ToolDefinition;
  filesCount: number;
  totalPageCount?: number;
  splitOptions: SplitOptions;
  setSplitOptions: React.Dispatch<React.SetStateAction<SplitOptions>>;
  compressOptions: CompressOptions;
  setCompressOptions: React.Dispatch<React.SetStateAction<CompressOptions>>;
  watermarkOptions: WatermarkOptions;
  setWatermarkOptions: React.Dispatch<React.SetStateAction<WatermarkOptions>>;
  pageNumberOptions: PageNumberOptions;
  setPageNumberOptions: React.Dispatch<React.SetStateAction<PageNumberOptions>>;
  protectOptions: ProtectOptions;
  setProtectOptions: React.Dispatch<React.SetStateAction<ProtectOptions>>;
  unlockOptions: UnlockOptions;
  setUnlockOptions: React.Dispatch<React.SetStateAction<UnlockOptions>>;
  jpgToPdfOptions: JpgToPdfOptions;
  setJpgToPdfOptions: React.Dispatch<React.SetStateAction<JpgToPdfOptions>>;
  pdfToJpgOptions: PdfToJpgOptions;
  setPdfToJpgOptions: React.Dispatch<React.SetStateAction<PdfToJpgOptions>>;
  signOptions: SignPdfOptions;
  setSignOptions: React.Dispatch<React.SetStateAction<SignPdfOptions>>;
  editOptions: EditPdfOptions;
  setEditOptions: React.Dispatch<React.SetStateAction<EditPdfOptions>>;
  htmlOptions: HtmlToPdfOptions;
  setHtmlOptions: React.Dispatch<React.SetStateAction<HtmlToPdfOptions>>;
  redactOptions: RedactOptions;
  setRedactOptions: React.Dispatch<React.SetStateAction<RedactOptions>>;
  cropOptions: CropOptions;
  setCropOptions: React.Dispatch<React.SetStateAction<CropOptions>>;
  flattenOptions: FlattenOptions;
  setFlattenOptions: React.Dispatch<React.SetStateAction<FlattenOptions>>;
  headerFooterOptions: HeaderFooterOptions;
  setHeaderFooterOptions: React.Dispatch<React.SetStateAction<HeaderFooterOptions>>;
  grayscaleOptions: GrayscaleOptions;
  setGrayscaleOptions: React.Dispatch<React.SetStateAction<GrayscaleOptions>>;
  nupOptions: NupOptions;
  setNupOptions: React.Dispatch<React.SetStateAction<NupOptions>>;
  removePagesOptions: RemovePagesOptions;
  setRemovePagesOptions: React.Dispatch<React.SetStateAction<RemovePagesOptions>>;
  extractPagesOptions: ExtractPagesOptions;
  setExtractPagesOptions: React.Dispatch<React.SetStateAction<ExtractPagesOptions>>;
  invertOptions: InvertOptions;
  setInvertOptions: React.Dispatch<React.SetStateAction<InvertOptions>>;
  onSortFiles?: (order: 'asc' | 'desc') => void;
  onRotateAll?: (direction: 'left' | 'right') => void;
  onExecute: () => void;
  isProcessing: boolean;
  isValid: boolean;
}

export const OptionsSidebar: React.FC<OptionsSidebarProps> = ({
  tool,
  filesCount,
  totalPageCount,
  splitOptions,
  setSplitOptions,
  compressOptions,
  setCompressOptions,
  watermarkOptions,
  setWatermarkOptions,
  pageNumberOptions,
  setPageNumberOptions,
  protectOptions,
  setProtectOptions,
  unlockOptions,
  setUnlockOptions,
  jpgToPdfOptions,
  setJpgToPdfOptions,
  pdfToJpgOptions,
  setPdfToJpgOptions,
  signOptions,
  setSignOptions,
  editOptions,
  setEditOptions,
  htmlOptions,
  setHtmlOptions,
  redactOptions,
  setRedactOptions,
  cropOptions,
  setCropOptions,
  flattenOptions,
  setFlattenOptions,
  headerFooterOptions,
  setHeaderFooterOptions,
  grayscaleOptions,
  setGrayscaleOptions,
  nupOptions,
  setNupOptions,
  removePagesOptions,
  setRemovePagesOptions,
  extractPagesOptions,
  setExtractPagesOptions,
  invertOptions,
  setInvertOptions,
  onSortFiles,
  onRotateAll,
  onExecute,
  isProcessing,
  isValid,
}) => {
  const [showPassword, setShowPassword] = React.useState(false);
  const [signMode, setSignMode] = React.useState<'draw' | 'type'>('draw');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);

  // Digital Signature Pad Logic
  useEffect(() => {
    if (tool.id !== 'sign-pdf' || signMode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = '#002B49';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const getPos = (e: MouseEvent | TouchEvent) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const startDraw = (e: MouseEvent | TouchEvent) => {
      isDrawing.current = true;
      const { x, y } = getPos(e);
      ctx.beginPath();
      ctx.moveTo(x, y);
    };

    const draw = (e: MouseEvent | TouchEvent) => {
      if (!isDrawing.current) return;
      e.preventDefault();
      const { x, y } = getPos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
    };

    const stopDraw = () => {
      if (!isDrawing.current) return;
      isDrawing.current = false;
      const dataUrl = canvas.toDataURL('image/png');
      setSignOptions(prev => ({ ...prev, signatureDataUrl: dataUrl }));
    };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDraw);
    canvas.addEventListener('mouseleave', stopDraw);
    canvas.addEventListener('touchstart', startDraw);
    canvas.addEventListener('touchmove', draw);
    canvas.addEventListener('touchend', stopDraw);

    return () => {
      canvas.removeEventListener('mousedown', startDraw);
      canvas.removeEventListener('mousemove', draw);
      canvas.removeEventListener('mouseup', stopDraw);
      canvas.removeEventListener('mouseleave', stopDraw);
      canvas.removeEventListener('touchstart', startDraw);
      canvas.removeEventListener('touchmove', draw);
      canvas.removeEventListener('touchend', stopDraw);
    };
  }, [tool.id, signMode]);

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      setSignOptions(prev => ({ ...prev, signatureDataUrl: '' }));
    }
  };

  return (
    <div className="w-full lg:w-80 xl:w-96 bg-white border border-gray-200 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
      <div className="space-y-6">
        {/* Header */}
        <div className="border-b border-gray-100 pb-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-400">
            <Sliders size={14} />
            <span>Options</span>
          </div>
          <h2 className="text-xl font-black text-gray-900 mt-1">{tool.title}</h2>
        </div>

        {/* 1. Merge */}
        {tool.id === 'merge-pdf' && (
          <div className="space-y-4">
            <p className="text-xs text-gray-500">
              Files will be merged in the order shown on the left.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => onSortFiles?.('asc')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl text-xs font-semibold text-gray-700 border border-gray-200"
              >
                <SortAsc size={14} /> Sort A-Z
              </button>
              <button
                onClick={() => onSortFiles?.('desc')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl text-xs font-semibold text-gray-700 border border-gray-200"
              >
                <SortDesc size={14} /> Sort Z-A
              </button>
            </div>
            <div className="p-3 bg-red-50/50 rounded-xl border border-red-100 text-xs text-red-700 font-medium">
              {filesCount} {filesCount === 1 ? 'file' : 'files'} ready to combine
            </div>
          </div>
        )}

        {/* 2. Split */}
        {tool.id === 'split-pdf' && (
          <div className="space-y-4">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Split Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSplitOptions(prev => ({ ...prev, mode: 'range' }))}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  splitOptions.mode === 'range' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-gray-50 text-gray-600 border'
                }`}
              >
                Custom Ranges
              </button>
              <button
                onClick={() => setSplitOptions(prev => ({ ...prev, mode: 'extract-all' }))}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all ${
                  splitOptions.mode === 'extract-all' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-gray-50 text-gray-600 border'
                }`}
              >
                Extract All
              </button>
            </div>

            {splitOptions.mode === 'range' && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-700 block">
                  Page Ranges {totalPageCount ? `(Total: ${totalPageCount} pages)` : ''}
                </label>
                <input
                  type="text"
                  value={splitOptions.ranges}
                  onChange={(e) => setSplitOptions(prev => ({ ...prev, ranges: e.target.value }))}
                  placeholder="e.g. 1-3, 5, 8-10"
                  className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
          </div>
        )}

        {/* 3. Compress */}
        {tool.id === 'compress-pdf' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Compression Level
            </label>
            <div className="space-y-2">
              <div
                onClick={() => setCompressOptions({ level: 'extreme' })}
                className={`p-3.5 rounded-xl border cursor-pointer ${
                  compressOptions.level === 'extreme' ? 'border-indigo-600 bg-indigo-50/50' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="font-bold text-sm text-gray-900">Extreme Compression</div>
                <div className="text-xs text-gray-500">Maximum size reduction</div>
              </div>
              <div
                onClick={() => setCompressOptions({ level: 'recommended' })}
                className={`p-3.5 rounded-xl border cursor-pointer ${
                  compressOptions.level === 'recommended' ? 'border-indigo-600 bg-indigo-50/50' : 'border-gray-200 bg-white'
                }`}
              >
                <div className="flex justify-between font-bold text-sm text-gray-900">
                  <span>Recommended</span>
                  <span className="text-[10px] px-2 py-0.5 bg-indigo-600 text-white rounded-full">POPULAR</span>
                </div>
                <div className="text-xs text-gray-500">Good quality, high compression</div>
              </div>
            </div>
          </div>
        )}

        {/* 4. Sign PDF */}
        {tool.id === 'sign-pdf' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setSignMode('draw')}
                className={`py-2 rounded-xl text-xs font-bold ${
                  signMode === 'draw' ? 'bg-indigo-600 text-white' : 'bg-gray-50 text-gray-600 border'
                }`}
              >
                Draw Signature
              </button>
              <button
                onClick={() => setSignMode('type')}
                className={`py-2 rounded-xl text-xs font-bold ${
                  signMode === 'type' ? 'bg-indigo-600 text-white' : 'bg-gray-50 text-gray-600 border'
                }`}
              >
                Type Name
              </button>
            </div>

            {signMode === 'draw' ? (
              <div className="space-y-2">
                <div className="border border-gray-300 rounded-xl overflow-hidden bg-white shadow-inner relative">
                  <canvas ref={canvasRef} width={320} height={130} className="w-full h-32 cursor-crosshair" />
                  <button
                    onClick={clearSignature}
                    className="absolute top-2 right-2 text-[10px] font-bold text-gray-400 hover:text-red-500 bg-gray-50 px-2 py-1 rounded border"
                  >
                    Clear
                  </button>
                </div>
                <span className="text-[11px] text-gray-400 block text-center">Draw with your mouse or finger</span>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-700 block">Signer Full Name</label>
                <input
                  type="text"
                  value={signOptions.signerName}
                  onChange={e => setSignOptions(prev => ({ ...prev, signerName: e.target.value }))}
                  placeholder="e.g. John Doe"
                  className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm italic font-serif"
                />
              </div>
            )}
          </div>
        )}

        {/* 5. Edit PDF */}
        {tool.id === 'edit-pdf' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Add Text / Comment</label>
              <textarea
                rows={3}
                value={editOptions.addedText}
                onChange={e => setEditOptions(prev => ({ ...prev, addedText: e.target.value }))}
                placeholder="Enter text to stamp on document..."
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="hl"
                checked={editOptions.highlightText}
                onChange={e => setEditOptions(prev => ({ ...prev, highlightText: e.target.checked }))}
                className="accent-[#e5322d] w-4 h-4"
              />
              <label htmlFor="hl" className="text-xs font-semibold text-gray-700 cursor-pointer">
                Highlight text box (Yellow)
              </label>
            </div>
          </div>
        )}

        {/* 6. HTML to PDF */}
        {tool.id === 'html-to-pdf' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">HTML Code or Text</label>
              <textarea
                rows={5}
                value={htmlOptions.htmlInput}
                onChange={e => setHtmlOptions(prev => ({ ...prev, htmlInput: e.target.value }))}
                placeholder="Paste HTML or raw text..."
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono"
              />
            </div>
          </div>
        )}

        {/* 7. PDF to Word / Excel / PPT Informational Callouts */}
        {(tool.id === 'pdf-to-word' || tool.id === 'pdf-to-excel' || tool.id === 'pdf-to-powerpoint') && (
          <div className="p-4 bg-blue-50 border border-blue-100 rounded-2xl text-xs text-blue-800 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <FileText size={16} /> Ready for Conversion
            </div>
            <p>
              Extracts text streams and layout tables client-side into authentic Microsoft Office format.
            </p>
          </div>
        )}

        {/* 8. PDF/A Callout */}
        {tool.id === 'pdf-to-pdfa' && (
          <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl text-xs text-gray-700 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5 text-gray-900">
              <Shield size={16} /> ISO 19005-1 Standard
            </div>
            <p>Embeds PDF/A-1b archiving metadata dictionary for long-term document preservation.</p>
          </div>
        )}

        {/* 9. Repair PDF Callout */}
        {tool.id === 'repair-pdf' && (
          <div className="p-4 bg-teal-50 border border-teal-100 rounded-2xl text-xs text-teal-800 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Wrench size={16} /> Fault-Tolerant Engine
            </div>
            <p>Scans and rebuilds damaged cross-reference xref streams and recovers dangling objects.</p>
          </div>
        )}

        {/* 10. Extract Text Callout */}
        {tool.id === 'ocr-pdf' && (
          <div className="p-4 bg-indigo-50 border border-indigo-100 rounded-2xl text-xs text-indigo-800 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <Search size={16} /> Text Transcript Extraction
            </div>
            <p>Extracts all selectable text content page by page and exports as a clean text document.</p>
          </div>
        )}

        {/* 11. Compare PDF Callout */}
        {tool.id === 'compare-pdf' && (
          <div className="p-4 bg-purple-50 border border-purple-100 rounded-2xl text-xs text-purple-800 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <GitCompare size={16} /> Document Comparison
            </div>
            <p>Upload at least 2 documents to generate an analytical comparison summary.</p>
          </div>
        )}

        {/* 12. Sanitize PDF Callout */}
        {tool.id === 'redact-pdf' && (
          <div className="p-4 bg-zinc-100 border border-zinc-200 rounded-2xl text-xs text-zinc-800 space-y-1.5">
            <div className="font-bold flex items-center gap-1.5">
              <EyeOff size={16} /> Document Sanitization
            </div>
            <p>Removes all hidden author metadata, revision timestamps, software producer tags, and keywords from the PDF file.</p>
          </div>
        )}

        {/* 13. Protect Options */}
        {tool.id === 'protect-pdf' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Set Document Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={protectOptions.password}
                onChange={e => setProtectOptions(prev => ({ ...prev, password: e.target.value }))}
                placeholder="Enter password..."
                className="w-full p-3 pr-10 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3.5 text-gray-400"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        )}

        {/* 13b. Unlock Options */}
        {tool.id === 'unlock-pdf' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Enter Document Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={unlockOptions.password}
                onChange={e => setUnlockOptions(prev => ({ ...prev, password: e.target.value }))}
                placeholder="Enter document password..."
                className="w-full p-3 pr-10 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3.5 text-gray-400"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Leave blank if the document has no password or if permissions only are restricted.
            </p>
          </div>
        )}

        {/* 14. Watermark Options */}
        {tool.id === 'watermark-pdf' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-gray-700 block mb-1">Watermark Text</label>
              <input
                type="text"
                value={watermarkOptions.text}
                onChange={e => setWatermarkOptions(prev => ({ ...prev, text: e.target.value }))}
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
              />
            </div>
          </div>
        )}

        {/* 15. Crop PDF Options */}
        {tool.id === 'crop-pdf' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-gray-600">Margin Trim</label>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                {(['percent', 'pt'] as const).map(unit => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setCropOptions(prev => ({ ...prev, unit }))}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      cropOptions.unit === unit ? 'bg-white text-indigo-600 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    {unit === 'percent' ? '%' : 'pt'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(['top', 'bottom', 'left', 'right'] as const).map(side => (
                <div key={side}>
                  <label className="text-xs font-semibold text-slate-600 capitalize block mb-1">
                    {side} ({cropOptions.unit === 'percent' ? '%' : 'pt'})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={cropOptions.unit === 'percent' ? 40 : 250}
                    value={cropOptions[side]}
                    onChange={e => setCropOptions(prev => ({ ...prev, [side]: Number(e.target.value) || 0 }))}
                    className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCropOptions({ top: 5, right: 5, bottom: 5, left: 5, unit: 'percent' })}
                className="flex-1 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
              >
                5% Uniform
              </button>
              <button
                type="button"
                onClick={() => setCropOptions({ top: 10, right: 10, bottom: 10, left: 10, unit: 'percent' })}
                className="flex-1 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
              >
                10% Uniform
              </button>
            </div>
          </div>
        )}

        {/* 16. Flatten PDF Options */}
        {tool.id === 'flatten-pdf' && (
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={flattenOptions.flattenForms}
                onChange={e => setFlattenOptions(prev => ({ ...prev, flattenForms: e.target.checked }))}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">Flatten Form Fields</div>
                <div className="text-[11px] text-slate-500">Locks text inputs, checkboxes, and dropdowns.</div>
              </div>
            </label>
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={flattenOptions.rasterizePages}
                onChange={e => setFlattenOptions(prev => ({ ...prev, rasterizePages: e.target.checked }))}
                className="mt-0.5 accent-indigo-600"
              />
              <div>
                <div className="text-xs font-bold text-slate-800">Full Visual Rasterize</div>
                <div className="text-[11px] text-slate-500">Burns every layer, signature &amp; annotation permanently.</div>
              </div>
            </label>
          </div>
        )}

        {/* 17. Header & Footer Options */}
        {tool.id === 'header-footer' && (
          <div className="space-y-3">
            <div className="text-[11px] text-slate-500 bg-indigo-50/70 border border-indigo-100 rounded-lg p-2.5">
              Tokens: <code className="font-mono font-semibold text-indigo-700">{'{page}'}</code>,{' '}
              <code className="font-mono font-semibold text-indigo-700">{'{total}'}</code>,{' '}
              <code className="font-mono font-semibold text-indigo-700">{'{date}'}</code>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                value={headerFooterOptions.headerLeft}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, headerLeft: e.target.value }))}
                placeholder="Header Left (optional)"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
              <input
                type="text"
                value={headerFooterOptions.headerCenter}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, headerCenter: e.target.value }))}
                placeholder="Header Center (optional)"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
              <input
                type="text"
                value={headerFooterOptions.headerRight}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, headerRight: e.target.value }))}
                placeholder="Header Right (e.g. {date})"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
              <input
                type="text"
                value={headerFooterOptions.footerLeft}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, footerLeft: e.target.value }))}
                placeholder="Footer Left (e.g. Confidential)"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
              <input
                type="text"
                value={headerFooterOptions.footerCenter}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, footerCenter: e.target.value }))}
                placeholder="Footer Center (e.g. Page {page} of {total})"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
              <input
                type="text"
                value={headerFooterOptions.footerRight}
                onChange={e => setHeaderFooterOptions(prev => ({ ...prev, footerRight: e.target.value }))}
                placeholder="Footer Right (optional)"
                className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Font Size</label>
                <input
                  type="number"
                  min={7}
                  max={24}
                  value={headerFooterOptions.fontSize}
                  onChange={e => setHeaderFooterOptions(prev => ({ ...prev, fontSize: Number(e.target.value) || 10 }))}
                  className="w-full p-2 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-slate-600 block mb-1">Color</label>
                <input
                  type="color"
                  value={headerFooterOptions.color}
                  onChange={e => setHeaderFooterOptions(prev => ({ ...prev, color: e.target.value }))}
                  className="w-full h-9 p-1 bg-gray-50 border border-gray-200 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>
        )}

        {/* 18. Grayscale PDF Options */}
        {tool.id === 'grayscale-pdf' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Tone Profile
            </label>
            {(['normal', 'high'] as const).map(c => (
              <button
                key={c}
                type="button"
                onClick={() => setGrayscaleOptions(prev => ({ ...prev, contrast: c }))}
                className={`w-full p-3 rounded-xl border text-left transition-all ${
                  grayscaleOptions.contrast === c
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">
                  {c === 'normal' ? 'Standard Grayscale' : 'High-Contrast B&W'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {c === 'normal' ? 'Smooth shades for photos & documents' : 'Crisp dark text for scanning & print'}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* 19. Dark Mode PDF Options */}
        {tool.id === 'invert-pdf' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Dark Theme
            </label>
            {(['classic-dark', 'warm-sepia'] as const).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => setInvertOptions(prev => ({ ...prev, mode }))}
                className={`w-full p-3 rounded-xl border text-left transition-all ${
                  invertOptions.mode === mode
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900">
                  {mode === 'classic-dark' ? 'Pure Dark Slate' : 'Warm Night Sepia'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {mode === 'classic-dark' ? 'Deep charcoal background with crisp white text' : 'Reduced blue light for late-night reading'}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* 20. N-Up PDF Options */}
        {tool.id === 'nup-pdf' && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block mb-2">
                Pages Per Sheet
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([2, 4, 6, 9] as const).map(n => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setNupOptions(prev => ({ ...prev, pagesPerSheet: n }))}
                    className={`py-2.5 rounded-xl border text-xs font-bold transition-all ${
                      nupOptions.pagesPerSheet === n
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {n}-Up
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">Sheet Orientation</label>
              <select
                value={nupOptions.orientation}
                onChange={e => setNupOptions(prev => ({ ...prev, orientation: e.target.value as any }))}
                className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium"
              >
                <option value="auto">Auto (Best Fit)</option>
                <option value="portrait">Portrait (A4)</option>
                <option value="landscape">Landscape (A4)</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={nupOptions.drawBorders}
                onChange={e => setNupOptions(prev => ({ ...prev, drawBorders: e.target.checked }))}
                className="accent-indigo-600"
              />
              <span>Draw subtle border around each page</span>
            </label>
          </div>
        )}

        {/* 21. Remove Pages Options */}
        {tool.id === 'remove-pages' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Pages to Remove
            </label>
            <input
              type="text"
              value={removePagesOptions.pagesToRemove}
              onChange={e => setRemovePagesOptions({ pagesToRemove: e.target.value })}
              placeholder="e.g. 2, 4-6"
              className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
            />
            <p className="text-xs text-slate-500">
              Total pages detected: <strong>{totalPageCount || 1}</strong>. Enter page numbers or ranges to delete.
            </p>
          </div>
        )}

        {/* 22. Extract Pages Options */}
        {tool.id === 'extract-pages' && (
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600 block">
              Pages to Extract
            </label>
            <input
              type="text"
              value={extractPagesOptions.pagesToExtract}
              onChange={e => setExtractPagesOptions(prev => ({ ...prev, pagesToExtract: e.target.value }))}
              placeholder="e.g. 1, 3-5"
              className="w-full p-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={extractPagesOptions.separateFiles}
                onChange={e => setExtractPagesOptions(prev => ({ ...prev, separateFiles: e.target.checked }))}
                className="accent-indigo-600"
              />
              <span>Export each extracted page as a separate PDF (ZIP)</span>
            </label>
          </div>
        )}

        {/* 23. Reverse Pages Info */}
        {tool.id === 'reverse-pages' && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
            Reverses page order from <strong>Page {totalPageCount || 1} → Page 1</strong> cleanly without re-encoding text or images.
          </div>
        )}
      </div>

      {/* Execute Button */}
      <div className="mt-8 pt-6 border-t border-gray-100">
        <button
          disabled={!isValid || isProcessing}
          onClick={onExecute}
          className="w-full flex items-center justify-center gap-2 py-4 px-6 text-base font-extrabold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed rounded-2xl shadow-lg shadow-indigo-600/25 hover:shadow-indigo-600/40 transition-all cursor-pointer"
        >
          <span>{isProcessing ? 'Processing...' : `${tool.actionText} →`}</span>
        </button>
      </div>
    </div>
  );
};
