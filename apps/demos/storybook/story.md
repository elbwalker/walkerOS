# Atomic Design Component Structure

This structure follows the atomic design methodology and provides a basis for
automatically generating component folders, files, and example content. Each
level (atom, molecule, organism) includes component names and associated example
props for use in Storybook.

One shared kit (`src/shared`, stories under `Shared/*`) serves every demo. Six
demos build on it: **Shop**, a shop with products, cart and checkout, **Media**,
a streaming site, **Careers**, a career site from the job board to the sent
application, **Lead gen**, a robot maker's site from the Open House to the sent
request and the company account, **SaaS**, a planning tool's site from the free
trial to the subscription, and **Travel**, a travel site from the offers to the
confirmed booking. Every visible string goes through the text function, so each
component shows English or Elbish; tags stay English.

---

# Shared

## 🧪 Atoms

### Badge

- Example Text: "Schnapper"

### Button

- Variants: Primary, Secondary, Link, Icon; sizes md and sm
- Example Texts:
  - Primary: "Confirm order"
  - Secondary: "Add to cart"
  - Link: "Continue Shopping"

### Heading

- Levels: 1 to 4, sized by a design type style
- Example Texts: "Recommendations", "Our Top Series"

### Icon

- Types: Star, Check, Check circle, X circle, Info, Warning, Trash, Cart, Globe,
  Shield check, Search, Play, Pause, Replay, Share, Profile, Slash, Facebook,
  Instagram, Twitter, GitHub, YouTube

### Image

- Types: Thumbnail, Banner, Postcard; an offline placeholder
- Tags: context `component:Image` only, so no image property leaks into the
  entity around it

### Input

- Example: email address field

### Link

- Variants: Subtle, Primary, Secondary, Link
- Example Texts: "Get started", "Learn more"

### Price

- Example Amounts: "€140", "€220.00", "€39.76"

### Select

- Example Options:
  - Country: "United States", "Canada", "Mexico"
  - Quantity: 1 to 8

### StarRating

- Example: 4 out of 5 stars

### Text

- Variants: Lead, Body large, Body, UI, Small, Label, Eyebrow
- Example Text: "Open your console to see how we measure."

---

## ⚙️ Molecules

### BannerText

- Headline: "Life in Code"
- Subtitle: "Balancing Passion and Work"

### FilterChips

- A labelled group of checkbox chips; any number can be picked
- Example: "Content type" with "Series", "Movies", "Documentaries"
- Tags: the group entity `filter` with `type`; each checkbox `click:apply` and
  `option:<value>`, never its label
- A click sends `filter apply` with the option it toggles, on and off

### FormField

- Example Labels: "Email address", "Country"

### LanguageToggle

- Buttons: "English", "Elbish" (never translated)
- Tags: global `language:en` or `language:elbish`

### NavLinks

- The one-pager's anchors, such as "Promotion", "Recommendations"

### SearchForm

- The search row the header's magnifier opens: a required field and "Search"
- Tags: entity `search` with `submit`, `term:#value` on the field

### ShareButton

- "Share" copies the link to an anchor on this page (`#<hash>`, without the demo
  user), then says "Link copied", or "Link not copied: <reason>", a notice never
  translated
- Tags: `click:share`, so its click sends the share event of the entity around
  it, whatever the copy does; optional scoped properties only that click carries

### SocialLinks

- Links: Facebook, Instagram, Twitter, GitHub, YouTube

### StatusMessage

- Tones: Success, Danger, Warning, Info, each an icon and words
- Example Texts: "In stock and ready to ship", "Status: unknown"

### TaggedButton

- Texts: "Explore Now", "Activate Now"
- A link when given an in-page `href` ("Explore Now" leads to `#watch`)
- Tags: `cta` and the action, context `component:TaggedButton`

### UserSwitch

- Personas: Anonymous; "Log in as" Lisa Loyal, Sam Sales; "Sign up as" Nina New
  (never translated)
- Tags: `data-elbuser` with the persona's user, none for Anonymous; on the load
  after a switch, entity `user` with `load:login` or `load:signup` and
  `method:password`

---

## 🧩 Organisms

### Header

- Components:
  - Brand (optional)
  - NavLinks
  - LanguageToggle and UserSwitch (the controls)
  - The search magnifier, which opens SearchForm in a row under the header
  - A demo's extras: Shop's CartLink

### Footer

- Components:
  - The newsletter form (email, "Subscribe"), its address never tagged
  - Link
  - SocialLinks
- Tags: `scroll:read` (a page event); the form `form` with `submit` and
  `id:newsletter;name:newsletter`

### PromotionBanner

- Components:
  - BannerText
  - TaggedButton
- Example Data:
  - Headline: "Activate Kids Mode"
  - Subtitle: "Create a safe space for younger viewers."
  - Button Text: "Activate Now"
- A link when given an in-page `ctaHref` (Careers: "See open jobs" leads to
  `#jobs`)
- Tags: entity `promotion` with `impression:visible` and the `id`, `name` and
  `slot` of the promotion it is given (Media: `id:promo_kids_mode`,
  `slot:banner`)

---

## 🍪 Consent

### ConsentBanner

- Story: `Shared/Consent/ConsentBanner`
- The demo's consent tool, rendered beside the page by the site boot and the
  page stories, sticky at the bottom: status, "Accept", "Reset", "Decline" and a
  notice when a choice was not sent
- States: unknown, accepted, denied

---

## 🗂️ Templates

### OnePager

- Slots: header, sections, footer
- VirtualPage: a section a feature gap below the one before, its id the anchor;
  with `observe` it carries `data-elbobserve`, so walker.js registers tags that
  appear after it has run

---

# Shop

Every component reads its content from `src/demos/shop/data.ts` and its tags
carry over from the static tagging demo.

## 🧪 Atoms

### ProductImage

- An offline placeholder named after the item
- Example Names: "Everyday Ruck Snack", "Cool Cap"

---

## ⚙️ Molecules

### Breadcrumb

- Example Items: "Travel", "Bags"
- Tags: `category:Travel/Bags` from the product detail

### CartLineItem

- Components: ProductImage, ProductFacts, Price, Select (quantity), Button
  (remove)
- Example Data: "Everyday Ruck Snack", Black, Large, €220.00
- Tags: entity `product`, `price;currency`, `quantity:#value`, remove
  `click:remove`

### CartLink

- Example Data: cart "€249"
- Tags: global `cart_value:249`

### OrderItem

- Components: ProductImage, ProductFacts, Price
- Example Data: "Cool Cap", Green, One Size, €39.00
- Tags: entity `product`, `price;currency`

### ProductCard

- Components: ProductImage, Heading, Badge, Price, Button
- Example Data: "Everyday Ruck Snack" €140, "Cool Cap" €39 with "Schnapper"
- Tags: entity `product` with `impression:visible`, `click`, `id`, `name`,
  `price;currency`, `flag`, `quantity:1`, `position`; "Add to cart" `click:add`
  in context `shopping:cart`

### ProductFacts

- Example Data: "Everyday Ruck Snack", Black, Large
- Tags: `name`, `color`, `size` of the `product`

### PromotionCard

- Example Data:
  - Title: "Setting up tracking easily"
  - Text: "Open your console to see how we measure."
  - Buttons: "Get started", "Learn more"
- Tags: entity `promotion` with `impression:visible`, `id:promo_autumn26`,
  `slot:hero`, `category:analytics`, `name:#innerText`; both buttons `click`,
  each with its own scoped `cta` (`data-elb_`): `Get started`, `Learn more`

### SummaryRow

- Example Data: "Shipping" €5.00, "Total" €254.00
- Tags: the amount as a property of `cart`, `checkout` or `order`

### ChoiceGroup

- Cards of a required choice, none picked at first: delivery (Standard, Express)
  and payment (Card, PayPal, Invoice)
- Tags: the fieldset its own `checkout` with `step`, `value`, `currency`; each
  radio `click:shipping` or `click:payment` with its method

---

## 🧩 Organisms

### PromotionHero

- Components:
  - PromotionCard
- Tags: context `test:engagement;category:analytics`

### Recommendations

- Components:
  - Heading
  - FilterChips ("Price", one option "Under €100", shows products below 100)
  - ProductCard
  - Button ("Add product", appends from the demo catalog)
- Section Title: "Recommendations"
- Tags: context `module:recommendations`; the grid `data-elbobserve`,
  `shopping:inspo` and `list:Recommendations`

### ProductDetail

- Components:
  - Breadcrumb
  - Heading, Price, StarRating, Text
  - StatusMessage
  - ProductImage
- Example Data: "Everyday Ruck Snack", €220, 1624 reviews
- Tags: context `shopping:detail`; entity `product` with `impression:view` and
  `id:rcksnck`

### Cart

- Components:
  - CartLineItem
  - SummaryRow (subtotal)
  - Link ("Go to checkout")
- Tags: context `shopping:cart`; entity `cart` with `impression:view`, the lines
  nested

### Checkout

- Components:
  - FormField
  - ChoiceGroup (delivery, payment)
  - CartLineItem
  - SummaryRow
  - Button ("Confirm order", the form's submit, untagged)
- Tags: context `shopping:checkout`; the order summary entity `checkout` with
  `impression:start`

### OrderComplete

- Components:
  - StatusMessage ("Payment successful")
  - OrderItem
  - SummaryRow
  - Button ("Cancel order")
- Example Data: "Thanks for ordering", tracking number, shipping address
- A muted line until Confirm order; a reload mutes it again
- Tags: context `shopping:complete`; entity `order` with `impression:complete`
  and `id:0rd3r1d`; "Cancel order" `click:refund`

---

## 📄 Pages

### ShopPage

- Story: `Shop/Pages/Shop`
- Components: Header (with CartLink), PromotionHero, Recommendations,
  ProductDetail, Cart, Checkout, OrderComplete, Footer in OnePager
- Anchors: `#promotion`, `#recommendations`, `#product`, `#cart`, `#checkout`,
  `#order`

---

# Media

Every section reads its content from `src/demos/media/data.ts`.

## ⚙️ Molecules

### CarouselItem

- Titles:
  - "Debugging Dreams"
  - "Code Wars"
  - "Return of the Bug"
- Tags: entity `content` with `click`, `id`, `type`, `title` and `position`

---

## 🧩 Organisms

### HeroBanner

- Components:
  - Image (Banner)
  - BannerText
  - TaggedButton
- Example Data:
  - Title: "Life in Code"
  - Subtitle: "Balancing Passion and Work"
  - Button Text: "Explore Now"
- Tags: entity `promotion` with `impression:visible`, `id:promo_life_in_code`,
  `name`, `slot:hero`

### CarouselSection

- Components:
  - Heading (title)
  - CarouselItem
- Section Titles: "Our Top Series", "Movie Recommendations"
- Tags: context `list:<title>`, in English whatever the page shows

### WatchSection

- Components:
  - VideoPlayer
  - Heading, Text ("Life in Code", its length)
  - ShareButton (copies the link to `#watch`)
- Tags: entity `content` with `impression:view`,
  `id:C_12345;type:video;title:Life in Code`; "Share" `click:share`

### VideoPlayer

- Story: `Media/Organisms/VideoPlayer` (idle, playing, paused, ended, a send
  that fails)
- The walkerOS mark bouncing on a dark stage for 30 seconds, one toggle (Play,
  Pause, Replay), a progress bar and the time
- Sends through the page's elb: `video start`, `video progress` at 10, 25, 50
  and 75 percent, `video pause`, `video complete`, each with `id:C_12345`

---

## 📄 Pages

### MediaPage

- Story: `Media/Pages/Media`
- Components: Header (with the logo), HeroBanner, FilterChips ("Content type"
  over the rows: Series, Movies, Documentaries; none picked shows all),
  CarouselSection rows, PromotionBanner, an "Add row" button, WatchSection,
  Footer in OnePager
- Anchors: `#hero`, `#series`, `#films`, `#promotion`, `#documentaries`,
  `#watch`

---

# Careers

The career site of the fictional Example Group with Example Digital, Example
Health and Example Logistics. Every section reads its content from
`src/demos/careers/data.ts`. Each job gets one application reference per page
load, `ap_` and a random id (`src/demos/careers/reference.ts`): the apply box,
`job apply`, both form events and the form's hidden field carry it.

## 🧩 Organisms

### ArriveFrom

- Cards that stand in for other sites: "Job board A", "Social ad", "Career Day
  QR code"
- A link opens the page again with its `utm_source`, `utm_medium` and
  `utm_campaign` added to the current search (`user=` stays), so the next
  session start carries the campaign
- No tags

### JobBoard

- Components: FilterChips ("Level": "Entry level", "Professional", "Leadership";
  "Location": "Hamburg", "Munich"; "Company": "Example Digital", "Example
  Health", "Example Logistics"), eight job cards with "View job"
- Filters combine with AND, the picks within one filter with OR; a Level chip is
  a bucket of the jobs' own levels (Entry level: apprenticeship, student,
  internship; Professional: professional, senior); a filtered card stays mounted
- When no job matches: "No jobs match these filters." (a polite status) and
  "Clear filters", which clears every pick and returns focus to the first chip;
  neither sends an event
- Tags: the chips (`filter` with `type` `level`, `location` or `company`, each
  checkbox `click:apply` with its value as `option`: `entry`, `professional` or
  `leadership` for Level, the job's value for the others); each card a `job`
  with `impression:visible`, the eight job keys, its `position` in the whole
  list (a filter never changes it) and the list's `list:Job board`; "View job"
  `click:click`

### JobAd

- The selected job (first "Data Analyst"): its facts, tasks, profile and offer,
  a ShareButton (copies the link to `#job`), and the apply box beside the ad
- Tags: the ad `job` with `impression:view` and the eight job keys, each on the
  element that shows it; "Share" `click:share` with the scoped `method:link`,
  which only its own click carries; the apply box a `job` scope of its own with
  "Apply now" `click:apply` and a nested `application` with `id:<reference>` and
  `method:form`
- Example Health jobs use `method:ats`: "Apply now" links to
  `https://ats.example.com/apply/<job id>?ref=<reference>`, stays on the page
  and says "Simulates the hand-over to a form the applicant tracking system
  hosts: the link carries the reference, and this page sees no submit."

### ApplicationForm

- Muted ("Choose Apply now on a job to open its form") until "Apply now"
- First name, last name, email address, a CV that uploads nothing, the hidden
  field `reference` and "Send application"; then the thanks line with the
  reference
- Tags: the form `application` with `impression:start`, `submit:submit`,
  `id:<reference>` and `method:form`; its job summary `job` with `id`, `title`
  and `company`. No typed value is tagged

## 📄 Pages

### CareersPage

- Story: `Careers/Pages/Careers`
- Components: Header (with "Example Group"), PromotionBanner ("Career Day,
  Hamburg, tomorrow"), ArriveFrom, JobBoard, JobAd, ApplicationForm, Footer in
  OnePager
- Anchors: `#careerday`, `#arrive`, `#jobs`, `#job`, `#apply`
- The root carries `data-elbglobals="pagegroup:careers"`

---

# Lead gen

The site of the fictional robot maker Example Robotics. Every section reads its
content from `src/demos/leadgen/data.ts`. The lead form gets one lead id per
page load, `lead_` and a random id (`leadIdFor`, from the kit's `references`):
`lead submit` and the form's hidden field carry it. Nina New belongs to the
company account Example Works (`accountOf`).

## 🧩 Organisms

### CustomerStories

- Components: FilterChips ("Industry": "Manufacturing", "Logistics", "Food"),
  six story cards (company, title, industry)
- The picks combine with OR and every industry holds two stories, so no pick
  leaves the list empty; a filtered card stays mounted
- Tags: the chips (`filter` with `type:industry`, each checkbox `click:apply`
  with the industry as `option`); the cards carry none

### LeadForm

- "Talk to us": "What can we do for you?" ("Book a demo", "Get a quote", "Ask a
  question"), first name, last name, work email, company, the reference line,
  the hidden field `reference` and "Send request"; then the thanks line with the
  lead id
- Tags: the form `lead` with `submit:submit`, `id:<lead id>`, `value:2500` and
  `currency:EUR`, and `type` once a request is chosen (never before); the
  heading's wrapper a nested `form` with `id:contact-form` and `name:contact`.
  No typed value is tagged

### CompanyAccount

- Without an account: "Sign up through the user menu to open a company account."
- On the load after "Sign up as" Nina New: the welcome notice with Example
  Works, its industry, size, plan and account id; on her later loads, an
  untagged line with the account
- Tags: the welcome notice `account` with `load:create` and `id:acc_4x7k2m9q`,
  `name`, `industry`, `employees` and `plan`

## 📄 Pages

### LeadgenPage

- Story: `Leadgen/Pages/Leadgen`
- Components: Header (with "Example Robotics"), PromotionBanner ("Robot Lab Open
  House, tomorrow"), CustomerStories, LeadForm, CompanyAccount, Footer in
  OnePager
- Anchors: `#openhouse`, `#stories`, `#contact`, `#account`
- For a persona with a company account, the root carries
  `data-elbuser="account:<account id>"` on every load

---

# SaaS

The site of the fictional planning tool Example Planner. Every section reads its
content from `src/demos/saas/data.ts`. The subscription id is the billing
system's, fixed as `sub_9f21`. Lisa Loyal and Sam Sales share one company
account, Nina New has her own (`accountOf`).

## 🧩 Organisms

### TemplateGallery

- Components: FilterChips ("Team": "Marketing", "Engineering", "Operations"),
  six template cards (name, one line, team)
- The picks combine with OR and every team holds two templates, so no pick
  leaves the gallery empty; a filtered card stays mounted
- Tags: the chips (`filter` with `type:team`, each checkbox `click:apply` with
  the team as `option`); the cards carry none

### PricingTable

- Three plans side by side: Starter (€9), Business (€49, "Most popular") and
  Scale (€99) per month, plus VAT, with their user counts
- "Start free trial" picks the plan for the trial form and Billing and leads to
  `#trial`
- No tags: the plan rides `trial start` and `subscription start`

### TrialForm

- "Start your free trial": the picked plan, work email, company name and "Start
  free trial"; then the thanks line with the plan
- Tags: the form `trial` with `submit:start` and `end`, 14 days after the page
  loaded; the plan box a nested `plan` with `id` and `name`. No typed value is
  tagged

### Billing

- "In the product, after the trial.": the picked plan with its price and "Start
  subscription", untagged until pressed
- "Start subscription" pins the plan and reveals the subscription box and,
  beside it, the cancel form ("Why are you cancelling?", "Cancel subscription");
  then the status line
- Tags: the box `subscription` with `impression:start`, `id:sub_9f21`, the
  plan's price as `value`, `currency:EUR` and `interval:month`, its plan a
  nested `plan`; the cancel form a `subscription` of its own with
  `submit:cancel`, `id:sub_9f21`, and `reason` once one is picked (never before)

## 📄 Pages

### SaasPage

- Story: `SaaS/Pages/SaaS`
- Components: Header (with "Example Planner"), PromotionBanner ("Try Business
  free for 14 days"), TemplateGallery, PricingTable, TrialForm, Billing, Footer
  in OnePager
- Anchors: `#offer`, `#templates`, `#pricing`, `#trial`, `#billing`
- For a persona with a company account, the root carries
  `data-elbuser="account:<account id>"` on every load

---

# Travel

The site of the fictional travel company Example Travel. Every section reads its
content from `src/demos/travel/data.ts`. Each offer gets one booking number per
page load, `bk_` and a random id (`bookingNumberFor`, from the kit's
`references`): `booking start`, the booking form's hidden field and
`booking complete` carry it.

## 🧩 Organisms

### OfferList

- Components: FilterChips ("Location": "Lisbon", "Vienna", "Copenhagen"), six
  offer cards (type, title, city, "1 day" or "3 nights", price per person) with
  "View offer"
- The picks combine with OR and every city holds two offers, so no pick leaves
  the list empty; a filtered card stays mounted
- Tags: the chips (`filter` with `type:location`, each checkbox `click:apply`
  with the city as `option`); each card an `offer` with `impression:visible`,
  `id`, its `position` in the whole list (a filter never changes it), `type`,
  `title`, `location`, `price` and `currency` on the elements that show them,
  and the list's `list:Offers`; "View offer" `click:click`

### OfferDetail

- The selected offer (first "City walking tour", 60 EUR): its facts (location,
  type, duration, price per person) and text, and the action box "Plan or book"
  beside it with "Add to trip" (then "Added to your trip.") and "Book now"
- Tags: the body `offer` with `impression:view` and the six offer keys, each on
  the element that shows it; in the action box, two sibling scopes: `itinerary`
  with the offer keys and "Add to trip" `click:add`, and `booking` with the
  offer keys, `id:<booking number>` and "Book now" `click:start`

### BookingForm

- Muted ("Choose Book now on an offer to start a booking.") until "Book now"
- The offer with "Tomorrow" or "From tomorrow, 3 nights", the lead traveller's
  first and last name, "Participants" (1 to 4, default 2), "Add travel insurance
  (no extra cost)", the total, the hidden field `booking` and "Confirm booking";
  then the confirmation with the booking number
- Tags: none on the form; the confirmation `booking` with `impression:complete`,
  the offer keys, `id:<booking number>`, `start` tomorrow and `end` after the
  offer's nights (YYYY-MM-DD), `participants`, `insurance` and `value`, the
  price times the participants. No typed value is tagged

## 📄 Pages

### TravelPage

- Story: `Travel/Pages/Travel`
- Components: Header (with "Example Travel"), PromotionBanner ("City breaks,
  from tomorrow"), OfferList, OfferDetail, BookingForm, Footer in OnePager
- Anchors: `#citybreaks`, `#offers`, `#offer`, `#book`
- Each offer booked on a page load keeps its booking: another offer's "Book now"
  hides it, the offer's own shows it again, confirmed or not

# Next steps

- remove ard brand
