import Seo from "../components/Seo";
import { FaqList, FinalCta } from "../components/FaqList";
import { FAQ_ITEMS } from "../data/faq";
import { ROUTES } from "../data/site";

export default function Faq() {
  return (
    <>
      <Seo
        meta={ROUTES["/faq"]}
        canonicalPath="/faq"
        jsonLd={[
          {
            id: "ld-faq",
            data: {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: FAQ_ITEMS.map((item) => ({
                "@type": "Question",
                name: item.q,
                acceptedAnswer: { "@type": "Answer", text: item.a },
              })),
            },
          },
        ]}
      />
      <main id="main">
        <section className="block">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">FAQ</div>
              <h1>Frequently asked questions.</h1>
              <p className="sec-sub">
                Clear, honest answers on pricing, model keys, security, and platforms.
              </p>
            </div>
            <FaqList />
            <FinalCta />
          </div>
        </section>
      </main>
    </>
  );
}
