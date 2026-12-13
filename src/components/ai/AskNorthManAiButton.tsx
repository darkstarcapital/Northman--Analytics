import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import type { AiPageContext } from '../../types/northmanAi';
import { cn } from '../../utils/cn';

interface Props {
  context: AiPageContext;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function AskNorthManAiButton({
  context,
  label = 'Ask NorthMan AI',
  compact = false,
  className,
}: Props) {
  const navigate = useNavigate();

  const handleClick = () => {
    navigate('/ai', {
      state: { aiContext: context },
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border border-nm-blue/35 bg-nm-blue/10 font-medium text-nm-blue hover:border-nm-blue hover:bg-nm-blue/15 hover:text-nm-text-primary transition-colors cursor-pointer shrink-0',
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs',
        className
      )}
    >
      <Sparkles className="h-3.5 w-3.5 text-nm-green shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
