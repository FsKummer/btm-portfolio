"""Rebuild the two translations of Felipe's English CV with uv run scripts/localize_cv.py."""

# /// script
# requires-python = ">=3.10"
# dependencies = ["reportlab==5.2.0"]
# ///

import os
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

ORIGINAL = Path(__file__).resolve().parents[1] / "public/assets/docs/Felipe_Kummer_CV_2026_v2.pdf"
TECHNOLOGIES = (
    "Ruby on Rails • React • PostgreSQL • AWS • Kubernetes • Docker • MongoDB • Redis • Python • Go"
)
AWARDS = (("MVP", 2023), ("Everyday Hero", 2024), ("MVP", 2025))

TRANSLATIONS = {
    "pt-BR": {
        "title": "Currículo",
        "role": "Engenheiro de software | Ex-oficial de náutica em navios de GNL",
        "summary_heading": "Resumo profissional",
        "summary": (
            "Engenheiro de software com mais de três anos de experiência no desenvolvimento e na operação de "
            "plataformas SaaS, APIs e sistemas em nuvem. Na Runa, uma das principais plataformas de RH da América "
            "Latina, desenvolvo soluções para folha de pagamento e gestão de pessoas. Tenho experiência em "
            "desenvolvimento de backend, infraestrutura em nuvem, sistemas distribuídos, observabilidade, "
            "otimização de bancos de dados e entrega de produtos."
        ),
        "technologies": "Principais tecnologias",
        "experience": "Experiência profissional",
        "runa": "Engenheiro de software — Runa HR",
        "current_dates": "jan. de 2023 – presente",
        "responsibilities": (
            "Desenvolvo e mantenho sistemas críticos de folha de pagamento e RH usados por milhares de empresas em todo o México.",
            "Projeto e implemento serviços de backend, APIs, integrações e funcionalidades para os clientes.",
            "Crio soluções para automatizar a folha de pagamento, calcular impostos, atender a exigências legais, gerar relatórios e gerenciar funcionários.",
            "Aumento a confiabilidade, a escalabilidade e o desempenho da plataforma ao otimizar a infraestrutura e os bancos de dados.",
            "Opero ambientes de produção com AWS, Kubernetes, PostgreSQL, MongoDB, Redis e Datadog.",
        ),
        "awards": "Principais conquistas",
        "award": "Prêmio",
        "freelance": "Engenheiro de software freelancer",
        "projects": (
            "Desenvolvi plataformas de reservas de viagens, sistemas de automação, integrações e aplicações "
            "nativas da nuvem com FastAPI, Next.js, Go, Python, AWS e Ruby on Rails."
        ),
        "golar": "Oficial de náutica — Golar LNG",
        "golar_dates": "jul. de 2019 – out. de 2022",
        "duties": (
            "Fui responsável pela navegação, pela gestão da segurança, pelas operações de carga e pela resposta "
            "a emergências a bordo de navios de transporte de gás natural liquefeito (GNL) em rotas internacionais."
        ),
        "education": "Formação acadêmica",
        "data": "Le Wagon – Bootcamp de Engenharia de Dados",
        "web": "Le Wagon – Desenvolvimento Web Full Stack",
        "degree": "Bacharelado em Estudos Marítimos – EFOMM",
        "languages": "Idiomas",
        "fluency": "Português (nativo) • Inglês (fluente) • Espanhol (fluente)",
    },
    "es-MX": {
        "title": "Currículum",
        "role": "Ingeniero de software | Exoficial de cubierta en buques de GNL",
        "summary_heading": "Perfil profesional",
        "summary": (
            "Ingeniero de software con más de tres años de experiencia en desarrollo y operación de "
            "plataformas SaaS, API y sistemas en la nube. En Runa, una de las principales plataformas de RH de "
            "América Latina, desarrollo soluciones de nómina y gestión de personal. Tengo experiencia "
            "en desarrollo de backend, infraestructura en la nube, sistemas distribuidos, observabilidad, "
            "optimización de bases de datos y entrega de productos."
        ),
        "technologies": "Tecnologías principales",
        "experience": "Experiencia profesional",
        "runa": "Ingeniero de software — Runa HR",
        "current_dates": "ene. de 2023 – actualidad",
        "responsibilities": (
            "Desarrollo y mantengo sistemas críticos de nómina y recursos humanos que utilizan miles de empresas en todo México.",
            "Diseño e implemento servicios de backend, API, integraciones y funcionalidades para los clientes.",
            "Creo soluciones para automatizar la nómina, calcular impuestos, gestionar el cumplimiento normativo, generar reportes y administrar al personal.",
            "Optimizo las bases de datos y la infraestructura para mejorar la confiabilidad, la escalabilidad y el rendimiento de la plataforma.",
            "Opero entornos de producción con AWS, Kubernetes, PostgreSQL, MongoDB, Redis y Datadog.",
        ),
        "awards": "Logros destacados",
        "award": "Premio",
        "freelance": "Ingeniero de software independiente",
        "projects": (
            "Desarrollé plataformas de reservaciones de viajes, sistemas de automatización, integraciones y "
            "aplicaciones nativas de la nube con FastAPI, Next.js, Go, Python, AWS y Ruby on Rails."
        ),
        "golar": "Oficial de cubierta — Golar LNG",
        "golar_dates": "jul. de 2019 – oct. de 2022",
        "duties": (
            "Estuve a cargo de la navegación, la gestión de la seguridad, las operaciones de carga y la respuesta "
            "a emergencias a bordo de buques de transporte de gas natural licuado (GNL) en rutas internacionales."
        ),
        "education": "Formación académica",
        "data": "Le Wagon – Bootcamp de Ingeniería de Datos",
        "web": "Le Wagon – Desarrollo Web Full Stack",
        "degree": "Licenciatura en Estudios Marítimos – EFOMM",
        "languages": "Idiomas",
        "fluency": "Portugués (nativo) • Inglés (fluido) • Español (fluido)",
    },
}


def build_cv(language, text):
    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=40,
        rightMargin=40,
        topMargin=40,
        bottomMargin=34,
        title=f"Felipe Kummer – {text['title']}",
        author="Felipe Kummer",
        subject=text["role"],
        lang=language,
        creator="Felipe Kummer",
    )
    styles = getSampleStyleSheet()
    normal = styles["Normal"]
    heading = styles["Heading2"]
    bullet = ParagraphStyle("Bullet", parent=normal, leftIndent=10, bulletFontSize=10)
    items = [
        Paragraph("FELIPE KUMMER", styles["Title"]),
        Paragraph(text["role"], heading),
        Paragraph(
            'Joinville, Brasil | <link href="mailto:felipe.s.kummer@gmail.com">felipe.s.kummer@gmail.com</link>',
            normal,
        ),
        Paragraph(
            'LinkedIn: <link href="https://linkedin.com/in/felipe-kummer-dev">linkedin.com/in/felipe-kummer-dev</link>',
            normal,
        ),
        Paragraph('GitHub: <link href="https://github.com/FsKummer">github.com/FsKummer</link>', normal),
    ]

    def section(label):
        items.extend([Spacer(1, 6), Paragraph(text[label], heading)])

    def entry(role, dates):
        items.extend([Paragraph(f"<b>{text[role]}</b> ({text[dates]})", normal), Spacer(1, 5)])

    section("summary_heading")
    items.append(Paragraph(text["summary"], normal))
    section("technologies")
    items.append(Paragraph(TECHNOLOGIES, normal))
    section("experience")
    entry("runa", "current_dates")
    for task in text["responsibilities"]:
        items.append(Paragraph(task, bullet, bulletText="•"))
    items.extend([Spacer(1, 5), Paragraph(f"<b>{text['awards']}</b>", normal), Spacer(1, 5)])
    for award, year in AWARDS:
        items.append(Paragraph(f"{text['award']} {award} ({year})", bullet, bulletText="•"))
    items.append(Spacer(1, 13))
    entry("freelance", "current_dates")
    items.extend([Paragraph(text["projects"], normal), Spacer(1, 13)])
    entry("golar", "golar_dates")
    items.append(Paragraph(text["duties"], normal))
    section("education")
    for course, years in (("data", "2024"), ("web", "2022"), ("degree", "2014–2018")):
        items.append(Paragraph(f"<b>{text[course]}</b> ({years})", normal))
    section("languages")
    items.append(Paragraph(text["fluency"], normal))

    document.build(items)
    if document.page != 1:
        raise ValueError(f"Check the {language} layout. The CV should fit on one A4 page.")
    ORIGINAL.with_name(f"{ORIGINAL.stem}_{language}.pdf").write_bytes(buffer.getvalue())


if __name__ == "__main__":
    # Use the edition date for reproducible PDF metadata.
    edition = datetime(2026, 12, 28, tzinfo=timezone.utc)
    os.environ.setdefault("SOURCE_DATE_EPOCH", str(int(edition.timestamp())))
    for locale, translation in TRANSLATIONS.items():
        build_cv(locale, translation)
