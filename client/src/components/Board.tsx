import { useEffect, useMemo, useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { Chess, type Square } from 'chess.js';
import { useAuth } from '../lib/auth';

export interface BoardProps {
  fen: string;
  orientation?: 'white' | 'black';
  /** Which side the user may move. */
  movable?: 'white' | 'black' | 'both' | 'none';
  onMove?: (from: string, to: string, promotion?: string) => boolean;
  lastMove?: [string, string] | null;
  arrows?: [string, string, string?][];
  id?: string;
  extraSquareStyles?: Record<string, React.CSSProperties>;
}

export default function Board({ fen, orientation = 'white', movable = 'none', onMove, lastMove, arrows, id = 'board', extraSquareStyles }: BoardProps) {
  const { settings } = useAuth();
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);

  const chess = useMemo(() => { try { return new Chess(fen); } catch { return new Chess(); } }, [fen]);
  useEffect(() => { setSelected(null); setPromo(null); }, [fen]);

  const turn = chess.turn() === 'w' ? 'white' : 'black';
  const canMove = movable === 'both' || movable === turn;

  const targets = useMemo(() => {
    if (!selected || !canMove) return [] as { to: string; capture: boolean }[];
    return chess.moves({ square: selected as Square, verbose: true }).map((m) => ({ to: m.to, capture: !!m.captured }));
  }, [selected, chess, canMove]);

  const isPromotion = (from: string, to: string) => {
    const p = chess.get(from as Square);
    return !!p && p.type === 'p' && ((p.color === 'w' && to[1] === '8') || (p.color === 'b' && to[1] === '1'));
  };

  const tryMove = (from: string, to: string, promotion?: string) => {
    if (!canMove || !onMove) return false;
    const legal = chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to);
    if (!legal) return false;
    setSelected(null);
    return onMove(from, to, promotion);
  };

  const onSquareClick = (sq: string) => {
    if (!canMove) return;
    const piece = chess.get(sq as Square);
    if (selected && targets.some((t) => t.to === sq)) {
      if (isPromotion(selected, sq)) {
        if (settings.autoQueen) tryMove(selected, sq, 'q');
        else setPromo({ from: selected, to: sq });
        return;
      }
      tryMove(selected, sq);
      return;
    }
    if (piece && piece.color === chess.turn()) setSelected(sq === selected ? null : sq);
    else setSelected(null);
  };

  const styles: Record<string, React.CSSProperties> = {};
  if (lastMove && settings.highlightMoves) {
    styles[lastMove[0]] = { background: 'var(--board-last)' };
    styles[lastMove[1]] = { background: 'var(--board-last)' };
  }
  if (chess.inCheck()) {
    const kingSq = chess.board().flat().find((p) => p && p.type === 'k' && p.color === chess.turn())?.square;
    if (kingSq) styles[kingSq] = { background: 'radial-gradient(circle, rgba(255,40,40,.9) 0%, rgba(255,40,40,.35) 45%, transparent 75%)' };
  }
  if (selected) styles[selected] = { ...(styles[selected] || {}), background: 'var(--board-selected)' };
  for (const t of targets) {
    styles[t.to] = {
      ...(styles[t.to] || {}),
      background: t.capture
        ? 'radial-gradient(circle, transparent 58%, var(--board-dot) 60%)'
        : 'radial-gradient(circle, var(--board-dot) 22%, transparent 24%)',
      cursor: 'pointer',
    };
  }
  Object.assign(styles, extraSquareStyles || {});

  return (
    <div className="board-wrap">
      <Chessboard
        id={id}
        position={fen}
        boardOrientation={orientation}
        arePiecesDraggable={canMove}
        isDraggablePiece={({ piece }) => canMove && piece[0] === chess.turn()}
        onPieceDragBegin={(_p, sq) => setSelected(sq)}
        onPieceDrop={(from, to, piece) => {
          const promotion = isPromotion(from, to) ? piece[1].toLowerCase() : undefined;
          return tryMove(from, to, promotion);
        }}
        onPromotionCheck={(from, to) => isPromotion(from, to)}
        onPromotionPieceSelect={(piece, from, to) => {
          const f = from || promo?.from, t = to || promo?.to;
          setPromo(null);
          if (!piece || !f || !t) return false;
          return tryMove(f, t, piece[1].toLowerCase());
        }}
        showPromotionDialog={!!promo}
        promotionToSquare={(promo?.to as Square) || null}
        autoPromoteToQueen={settings.autoQueen}
        onSquareClick={onSquareClick}
        customSquareStyles={styles}
        customArrows={(arrows || []).map(([a, b, c]) => [a as Square, b as Square, c || 'rgba(255,170,0,.75)']) as any}
        customDarkSquareStyle={{ backgroundColor: settings.boardDark }}
        customLightSquareStyle={{ backgroundColor: settings.boardLight }}
        customBoardStyle={{ borderRadius: '6px', boxShadow: 'var(--board-shadow)' }}
        showBoardNotation={settings.showCoords}
        animationDuration={settings.animationMs}
      />
    </div>
  );
}
