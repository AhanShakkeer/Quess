import { Chessboard } from 'react-chessboard';
import { useAuth } from '../lib/auth';

export default function MiniBoard({ fen, orientation = 'white', id }: { fen: string; orientation?: 'white' | 'black'; id: string }) {
  const { settings } = useAuth();
  return (
    <Chessboard
      id={id}
      position={fen}
      boardOrientation={orientation}
      arePiecesDraggable={false}
      showBoardNotation={false}
      animationDuration={150}
      customDarkSquareStyle={{ backgroundColor: settings.boardDark }}
      customLightSquareStyle={{ backgroundColor: settings.boardLight }}
      customBoardStyle={{ borderRadius: '6px' }}
    />
  );
}
