import { Composition, registerRoot } from 'remotion'
import { calculateMetadata, TurnDemo, type Props } from './Video'
import { FPS } from './theme'

function Root() {
  return (
    <Composition<Props>
      id="TurnDemo"
      component={TurnDemo as never}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={FPS * 140}
      defaultProps={{ frames: { hook: 300, names: 300, problem: 400, promise: 260, app: 480, run: 340, code1: 500, code2: 500, close: 300 } }}
      calculateMetadata={calculateMetadata}
    />
  )
}

registerRoot(Root)
