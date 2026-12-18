import { useState, type ReactElement } from 'react';
import { ViewSource } from '@walkeros/explorer';
import logoImg from '../../../../assets/logo.png';
import { Button } from '../../../../shared/atoms/Button';
import { Link } from '../../../../shared/atoms/Link';
import type { DemoPageProps } from '../../../../shared/controls';
import { LanguageProvider, useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { Footer } from '../../../../shared/organisms/Footer';
import { Header, HeaderControls } from '../../../../shared/organisms/Header';
import { PromotionBanner } from '../../../../shared/organisms/PromotionBanner';
import { createTrackingProps } from '../../../../shared/tagger';
import { OnePager, VirtualPage } from '../../../../shared/templates/OnePager';
import { CarouselSection } from '../../organisms/CarouselSection';
import { HeroBanner } from '../../organisms/HeroBanner';
import { WatchSection } from '../../organisms/WatchSection';
import {
  contentTypeOptions,
  copyright,
  documentaries,
  extraRows,
  filmRecommendations,
  footerLinks,
  hero,
  kidsPromotion,
  navLinks,
  promotion,
  topSeries,
  type MediaRow,
} from '../../data';

const MediaContent = ({ controls }: DemoPageProps) => {
  const t = useText();
  const [extraRowCount, setExtraRowCount] = useState(0);
  const [contentTypes, setContentTypes] = useState<readonly string[]>([]);
  // A row stays mounted while filtered out, so its tags keep their triggers.
  const hides = ({ contentType }: MediaRow) =>
    contentTypes.length > 0 && !contentTypes.includes(contentType);
  const { elb } = controls;
  // Source views sit on the outermost tagged element of a section (the
  // organism's root) or of a card; no ancestor carries a click action.
  const sectionSource = (organism: ReactElement) => (
    <ViewSource elb={elb}>{organism}</ViewSource>
  );
  // Cards fill their slot in the carousel row and keep their width in it
  // (shrink-0): the row scrolls, it never squeezes a card.
  const cardSource = (card: ReactElement) => (
    <ViewSource elb={elb} stretch className="shrink-0">
      {card}
    </ViewSource>
  );

  return (
    // The page context the media demo has always sent, its first component
    // name included.
    <div
      {...createTrackingProps(
        { context: { stage: 'inspo' } },
        'MediathekTemplate',
      )}
    >
      <OnePager
        header={
          <Header
            brand={
              <Link href="#hero">
                <img
                  src={logoImg}
                  alt={t('Media Platform')}
                  className="h-8 w-auto"
                />
              </Link>
            }
            links={navLinks}
            controls={<HeaderControls controls={controls} />}
          />
        }
        footer={<Footer links={footerLinks} copyright={copyright} />}
      >
        {/* data-elbobserve: the walker auto-registers rows added below at
            runtime, so a new row's tagged items fire their events without a
            walker re-run. Section anchors sit on the page's own containers,
            never on a source view or inside an organism. */}
        <div data-elbobserve="">
          <div id="hero">{sectionSource(<HeroBanner {...hero} />)}</div>
          <div className="mx-auto max-w-7xl px-6 pt-6">
            <FilterChips
              label="Content type"
              type="content type"
              options={contentTypeOptions}
              selected={contentTypes}
              onToggle={(value) =>
                setContentTypes((current) => toggle(current, value))
              }
            />
          </div>
          <div id="series" hidden={hides(topSeries)}>
            {sectionSource(
              <CarouselSection {...topSeries} wrapItem={cardSource} />,
            )}
          </div>
          <div id="films" hidden={hides(filmRecommendations)}>
            {sectionSource(
              <CarouselSection
                {...filmRecommendations}
                type="postcard"
                wrapItem={cardSource}
              />,
            )}
          </div>
          <div id="promotion">
            {sectionSource(
              <PromotionBanner {...promotion} promotion={kidsPromotion} />,
            )}
          </div>
          <div id="documentaries" hidden={hides(documentaries)}>
            {sectionSource(
              <CarouselSection {...documentaries} wrapItem={cardSource} />,
            )}
          </div>

          {Array.from({ length: extraRowCount }, (_, index) => {
            const row = extraRows[index % extraRows.length];
            return (
              <div key={`extra-${index}`} hidden={hides(row)}>
                {sectionSource(
                  <CarouselSection
                    title={`${row.title} #${index + 1}`}
                    contentType={row.contentType}
                    items={row.items}
                    wrapItem={cardSource}
                  />,
                )}
              </div>
            );
          })}

          <div className="mx-auto max-w-7xl px-6 py-6">
            <Button
              variant="secondary"
              onClick={() => setExtraRowCount((count) => count + 1)}
            >
              {t('Add row')}
            </Button>
          </div>
        </div>
        <VirtualPage id="watch">
          {sectionSource(<WatchSection controls={controls} />)}
        </VirtualPage>
      </OnePager>
    </div>
  );
};

/** The media demo: a streaming site as one page, every section tagged. */
export const MediaPage = ({ controls }: DemoPageProps) => (
  <LanguageProvider language={controls.language}>
    <MediaContent controls={controls} />
  </LanguageProvider>
);
