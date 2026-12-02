# Atomic Design Component Structure

This structure follows the atomic design methodology and provides a basis for
automatically generating component folders, files, and example content. Each
level (atom, molecule, organism) includes component names and associated example
props for use in Storybook.

One shared kit (`src/shared`, stories under `Shared/*`) serves every demo. Two
demos build on it: **Shop**, the static tagging demo (`apps/demos/tagging`) as
components, and **Media**, a streaming site. Every visible string goes through
the text function, so each component shows English or Elbish; tags stay English.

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

### SocialLinks

- Links: Facebook, Instagram, Twitter, GitHub, YouTube

### StatusMessage

- Tones: Success, Danger, Warning, Info, each an icon and words
- Example Texts: "In stock and ready to ship", "Status: unknown"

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

### BannerText

- Headline: "Life in Code"
- Subtitle: "Balancing Passion and Work"

### CarouselItem

- Titles:
  - "Debugging Dreams"
  - "Code Wars"
  - "Return of the Bug"
- Tags: entity `content` with `click`, `id`, `type`, `title` and `position`

### TaggedButton

- Texts: "Explore Now", "Activate Now"
- A link when given an in-page `href` ("Explore Now" leads to `#watch`)
- Tags: `cta` and the action, context `component:TaggedButton`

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

### PromotionBanner

- Components:
  - BannerText
  - TaggedButton
- Example Data:
  - Headline: "Activate Kids Mode"
  - Subtitle: "Create a safe space for younger viewers."
  - Button Text: "Activate Now"
- Tags: entity `promotion` with `impression:visible`, `id:promo_kids_mode`,
  `name`, `slot:banner`

### WatchSection

- Components:
  - VideoPlayer
  - Heading, Text ("Life in Code", its length)
  - Button ("Share", copies the section's link)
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
- Components: Header (with the logo), HeroBanner, CarouselSection rows,
  PromotionBanner, an "Add row" button, WatchSection, Footer in OnePager
- Anchors: `#hero`, `#series`, `#films`, `#promotion`, `#documentaries`,
  `#watch`

# Next steps

- remove ard brand
