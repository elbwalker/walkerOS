import { useState, type ReactElement } from 'react';
import { ViewSource } from '@walkeros/explorer';
import { Link } from '../../../../shared/atoms/Link';
import type { DemoPageProps } from '../../../../shared/controls';
import { LanguageProvider, useText } from '../../../../shared/language';
import { Footer } from '../../../../shared/organisms/Footer';
import { Header, HeaderControls } from '../../../../shared/organisms/Header';
import { PromotionBanner } from '../../../../shared/organisms/PromotionBanner';
import { OnePager, VirtualPage } from '../../../../shared/templates/OnePager';
import { BookingForm } from '../../organisms/BookingForm';
import { OfferDetail } from '../../organisms/OfferDetail';
import { OfferList } from '../../organisms/OfferList';
import {
  cityBreaks,
  copyright,
  footerLinks,
  navLinks,
  offers,
  type Offer,
} from '../../data';

const TravelContent = ({ controls }: DemoPageProps) => {
  const t = useText();
  const [selected, setSelected] = useState<Offer>(offers[0]);
  // The offers booked on this load, and the one the booking section shows.
  const [booked, setBooked] = useState<Offer[]>([]);
  const [booking, setBooking] = useState<Offer>();
  const { elb } = controls;
  const book = (offer: Offer) => {
    setBooked((current) =>
      current.some(({ id }) => id === offer.id) ? current : [...current, offer],
    );
    setBooking(offer);
  };
  // Source views sit on a section's organism; no ancestor carries a click
  // action.
  const source = (organism: ReactElement) => (
    <ViewSource elb={elb}>{organism}</ViewSource>
  );

  return (
    <OnePager
      header={
        <Header
          brand={
            <Link href="#citybreaks" className="text-title-item">
              {t('Example Travel')}
            </Link>
          }
          links={navLinks}
          controls={<HeaderControls controls={controls} />}
        />
      }
      footer={<Footer links={footerLinks} copyright={copyright} />}
    >
      {/* Section anchors sit on the page's own containers, never on a source
          view or inside an organism. */}
      <div id="citybreaks">{source(<PromotionBanner {...cityBreaks} />)}</div>
      <div id="offers">{source(<OfferList onSelect={setSelected} />)}</div>
      {/* Keyed by offer, so another offer's page is new and sends its view. */}
      <VirtualPage id="offer" observe>
        <ViewSource key={selected.id} elb={elb}>
          <OfferDetail offer={selected} onBook={book} />
        </ViewSource>
      </VirtualPage>
      {/* One booking per offer and page load: each opened booking stays
          mounted, hidden while another shows, so a confirmation never mounts
          again and never sends a second `booking complete`. */}
      <VirtualPage id="book" observe>
        {!booking && source(<BookingForm />)}
        {booked.map((offer) => (
          <div key={offer.id} hidden={offer.id !== booking?.id}>
            {source(<BookingForm offer={offer} />)}
          </div>
        ))}
      </VirtualPage>
    </OnePager>
  );
};

/**
 * The travel demo: a travel site as one page, from the City breaks promotion
 * to the confirmed booking, every section tagged.
 */
export const TravelPage = ({ controls }: DemoPageProps) => (
  <LanguageProvider language={controls.language}>
    <TravelContent controls={controls} />
  </LanguageProvider>
);
