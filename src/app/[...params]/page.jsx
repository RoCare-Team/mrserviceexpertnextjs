import ServicePage from "@/app/components/pages/Services/brands";
import { notFound } from "next/navigation";
import { getBrandPageData } from "@/lib/brandPageData";
import { getPublicAiContent } from "@/lib/aiContent";
import { applianceMeta, isHomeAppliance } from "@/lib/homeCare";
import PartnerListingSection from "@/app/components/partners/PartnerListingSection";
import PartnerSidebar, { SIDEBAR_MAX } from "@/app/components/partners/PartnerSidebar";
import { getPagePartners } from "@/app/components/partners/pagePartners";
import { pageRobots } from "@/lib/localities";
import { getPageReviews } from "@/lib/pageReviews";
import { getPageFaqs } from "@/lib/pageFaqs";

export const dynamic = "force-dynamic"; // always read fresh from the DB

export async function generateMetadata({ params }) {
  const resolved = await params;
  const pathParams = resolved.params;

  if (!pathParams || pathParams.length !== 3) {
    return {
      title: "Page Not Found",
      description: "The page you are looking for does not exist.",
      robots: "noindex, nofollow",
    };
  }

  const [city, brand, cat] = pathParams;

  try {
    const data = await getBrandPageData(city, brand, cat);

    // Page not found → don't let crawlers index it.
    if (!data) {
      return {
        title: `Service in ${city} | Your Brand`,
        description: `Find the best services in ${city}. Book now!`,
        robots: "noindex, nofollow",
      };
    }

    // Home appliance brand pages use the fixed pattern with the brand before
    // the category; anything else keeps the meta saved in the DB.
    const appliance = isHomeAppliance(cat)
      ? applianceMeta({
          category: data.categoryname,
          city: data.city_name,
          brand: data.brandname,
        })
      : null;

    // Same rule as /{city}/{cat}: only a partner-made page with no partner left is noindex.
    const robots = await pageRobots({ cityId: data.city_id, categoryId: data.category_id, brandId: data.brand_id, pageId: data.page_id });

    return {
      title: appliance?.title || data?.content?.meta_title || `Service in ${city} | Your Brand`,
      description: appliance?.description || data?.content?.meta_description || `Find the best services in ${city}. Book now!`,
      keywords: data?.content?.meta_keywords || `services in ${city}, ${city} services`,
      alternates: {
        canonical: `https://www.mrserviceexpert.com/${city}/${brand}/${cat}`,
      },
      robots,
    };
  } catch (error) {
    console.error("generateMetadata error:", error);
    return {
      title: `Service in ${city} | Your Brand`,
      description: `Find the best services in ${city}. Book now!`,
      robots: "noindex, nofollow",
    };
  }
}

export default async function Page({ params }) {
  const resolved = await params;
  const pathParams = resolved.params;

  if (!pathParams || pathParams.length !== 3) {
    return notFound();
  }

  const [city, brand, cat] = pathParams;

  let data = null;
  try {
    data = await getBrandPageData(city, brand, cat);
  } catch (error) {
    // Only real DB/connection failures land here.
    console.error("Error fetching brand page:", error);
  }

  // notFound() throws — keep it outside the try/catch so it isn't swallowed.
  if (!data) {
    return notFound();
  }

  // AI-generated copy for this exact URL. null when none has been generated,
  // so the page renders no AI block at all.
  const aiContent = await getPublicAiContent(`${city}/${brand}/${cat}`);

  // Partners in this city/locality who service this brand — one query shared
  // by the sticky column and (when there are many) the full grid below.
  const partners = await getPagePartners({
    cityUrl: city.toLowerCase(),
    categoryUrl: cat.toLowerCase(),
    brandUrl: brand.toLowerCase(),
    brandName: data.brandname,
    baseCategoryName: data.categoryname,
    cityName: data.city_name,
    categoryName: `${data.brandname} ${data.categoryname}`,
  });
  const showGrid = partners && partners.first.total > SIDEBAR_MAX;
  const reviews = await getPageReviews(`${city}/${brand}/${cat}`);
  const faqs = await getPageFaqs(`${city}/${brand}/${cat}`);

  return (
    <ServicePage
      city={city}
      brand={brand}
      pagedata={data}
      cat={cat}
      aiContent={aiContent}
      partnerSidebar={<PartnerSidebar data={partners} />}
      partnerSection={showGrid ? <PartnerListingSection data={partners} /> : null}
      reviews={reviews}
      faqs={faqs}
    />
  );
}
