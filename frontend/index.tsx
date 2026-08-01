import { definePlugin, IconsModule, Millennium, PanelSection } from '@steambrew/client';
import { attachLogoToPopup, initializeLogoModule, LogoSettingsContent, stopLogoModule } from './logo';
import {
  attachHeroToPopup,
  artworkPositionerSettingsStyles,
  GamePageHeroSettingsContent,
  HeroPositionContent,
  initializeHeroModule,
  stopHeroModule,
} from './hero';
import { disposeDocumentRuntimes } from './window-runtime';

const ArtworkPositionerSettings = () => (
  <div className="artworkNativeSettings">
    <style>{artworkPositionerSettingsStyles}</style>
    <PanelSection title="LOGO PREFERENCES">
      <LogoSettingsContent />
    </PanelSection>
    <PanelSection title="GAME PAGE PREFERENCES">
      <GamePageHeroSettingsContent />
    </PanelSection>
    <PanelSection title="HERO POSITION">
      <HeroPositionContent embedded />
    </PanelSection>
  </div>
);

export default definePlugin(async () => {
  console.log('[artwork-positioner] Frontend startup');
  await initializeLogoModule();
  initializeHeroModule();

  const hookWindow = window as Window & {
    __ARTWORK_POSITIONER_WINDOW_HOOK__?: (popup: any) => void;
    __ARTWORK_POSITIONER_WINDOW_HOOK_REGISTERED__?: boolean;
  };
  hookWindow.__ARTWORK_POSITIONER_WINDOW_HOOK__ = (popup) => {
    attachHeroToPopup(popup);
    void attachLogoToPopup(popup);
  };
  if (!hookWindow.__ARTWORK_POSITIONER_WINDOW_HOOK_REGISTERED__ && Millennium.AddWindowCreateHook) {
    Millennium.AddWindowCreateHook((popup) => hookWindow.__ARTWORK_POSITIONER_WINDOW_HOOK__?.(popup));
    hookWindow.__ARTWORK_POSITIONER_WINDOW_HOOK_REGISTERED__ = true;
  }

  return {
    title: 'Artwork & Logo Positioner',
    icon: <IconsModule.Image />,
    content: <ArtworkPositionerSettings />,
    onDismount() {
      hookWindow.__ARTWORK_POSITIONER_WINDOW_HOOK__ = undefined;
      stopLogoModule();
      stopHeroModule();
      disposeDocumentRuntimes();
    },
  };
});
