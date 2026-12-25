"""Genéricos e pratos curados pt-PT — fonte única de verdade.

Valores POR 100 g (kcal, protein, carbs, fat) aproximados a TACO/USDA/CIQUAL
públicos; `portion` é o tamanho de dose típico (só para o parser usar como
default quando o utilizador não dá quantidade). Usado por:
- build_food_db.py (gera backend/data/foods_pt.json)
- a migração supabase/migrations/*_foods_genericos.sql (gera a partir desta lista)

Regra: nome em pt-PT curto e procurável ("Arroz branco cozido", não
"Arroz branco tipo longo cozido em água e sal").
"""

# (name, category, portion, kcal, protein, carbs, fat) — por 100 g
GENERICOS = [
    # carnes, peixe, ovos
    ("Peito de frango grelhado", "carne", 150, 165, 31, 0, 3.6),
    ("Frango assado (perna)", "carne", 150, 210, 26, 0, 12),
    ("Peru grelhado", "carne", 150, 160, 30, 0, 3),
    ("Bife de vaca grelhado", "carne", 150, 250, 26, 0, 15),
    ("Costeleta de porco grelhada", "carne", 130, 260, 25, 0, 17),
    ("Bife de porco grelhado", "carne", 150, 172, 27, 0, 6.5),
    ("Almôndegas de vaca", "carne", 120, 220, 14, 8, 14),
    ("Hambúrguer de vaca (grelhado)", "carne", 150, 250, 17, 8, 17),
    ("Salsicha fresca de porco", "carne", 80, 290, 13, 2, 26),
    ("Bacon frito", "carne", 30, 540, 37, 1, 42),
    ("Presunto", "carne", 40, 150, 20, 1, 8),
    ("Chouriço grelhado", "carne", 60, 450, 24, 1, 38),
    ("Peito de peru fatiado", "carne", 40, 104, 19, 1, 2.5),
    ("Ovo de galinha (cozido)", "ovos", 50, 143, 13, 1.1, 9.5),
    ("Ovo estrelado", "ovos", 60, 190, 13, 1, 14),
    ("Omelette (3 ovos)", "ovos", 180, 154, 11, 0.7, 11.5),
    ("Bacalhau cozido", "peixe", 200, 105, 23, 0, 0.9),
    ("Bacalhau grelhado", "peixe", 150, 130, 20, 0, 5),
    ("Sardinha grelhada", "peixe", 120, 208, 25, 0, 11),
    ("Sardinhas em lata (azeite escorrido)", "peixe", 90, 208, 25, 0, 11),
    ("Atum fresco grelhado", "peixe", 150, 130, 28, 0, 2),
    ("Atum em lata (água escorrido)", "peixe", 100, 116, 26, 0, 1),
    ("Salmão grelhado", "peixe", 150, 208, 20, 0, 13),
    ("Peixe-espada grelhado", "peixe", 150, 120, 22, 0, 4),
    ("Polvo cozido", "peixe", 150, 82, 15, 2, 1.5),
    ("Peixe grelhado (genérico)", "peixe", 150, 165, 26, 0, 6),
    # arroz, massa, batatas
    ("Arroz branco cozido", "acompanhamento", 140, 130, 2.7, 28, 0.3),
    ("Arroz integral cozido", "acompanhamento", 140, 124, 2.6, 25.8, 1),
    ("Massa cozida (espaguete)", "acompanhamento", 160, 158, 5.4, 31, 0.7),
    ("Massa recheada cozida", "acompanhamento", 180, 150, 6, 24, 4),
    ("Batata cozida", "acompanhamento", 150, 77, 2, 17, 0.1),
    ("Batata frita (caseira)", "acompanhamento", 150, 312, 3.4, 41, 15),
    ("Batatas fritas (pacote)", "snack", 30, 520, 6, 53, 27),
    ("Batata doce cozida", "acompanhamento", 150, 86, 1.6, 20, 0.1),
    ("Puré de batata", "acompanhamento", 180, 95, 2, 15, 2.5),
    # pão e cereais
    ("Pão de forma", "pão", 30, 260, 9, 50, 3),
    ("Pão de mistura", "pão", 50, 253, 8.5, 51, 1.8),
    ("Pão integral", "pão", 30, 240, 10, 42, 3.5),
    ("Broa de milho", "pão", 70, 266, 6.5, 54, 2.5),
    ("Torrada", "pão", 25, 390, 12, 74, 5),
    ("Aveia em flocos", "cereais", 40, 389, 16.9, 66.3, 6.9),
    ("Corn flakes", "cereais", 30, 380, 7, 84, 0.5),
    ("Granola", "cereais", 40, 450, 10, 60, 18),
    ("Tapioca (goma)", "cereais", 60, 98, 0, 24, 0.1),
    ("Papas de aveia com leite", "pequeno-almoço", 250, 92, 4, 13, 2.5),
    # laticínios
    ("Iogurte natural", "laticínio", 170, 61, 3.5, 4.7, 3.3),
    ("Iogurte grego", "laticínio", 170, 97, 9, 3.9, 5),
    ("Iogurte magro", "laticínio", 170, 35, 4, 4.5, 0.4),
    ("Skyr", "laticínio", 150, 63, 11, 4, 0.2),
    ("Queijo flamengo (fatiado)", "queijo", 30, 330, 24, 1, 26),
    ("Queijo mussarela", "queijo", 30, 280, 22, 3, 21),
    ("Queijo fresco", "queijo", 100, 167, 15, 2, 10.5),
    ("Queijo ralado", "queijo", 20, 400, 35, 2, 28),
    ("Requeijão", "queijo", 30, 300, 11, 3, 26),
    ("Manteiga", "gordura", 10, 717, 0.9, 0.1, 81),
    ("Nata (20% MG)", "laticínio", 30, 206, 2.4, 3, 20),
    ("Leite integral", "laticínio", 200, 64, 3.2, 4.8, 3.5),
    ("Leite meio gordo", "laticínio", 200, 50, 3.3, 4.7, 1.8),
    ("Leite magro", "laticínio", 200, 35, 3.4, 4.9, 0.3),
    # fruta
    ("Banana", "fruta", 120, 89, 1.1, 23, 0.3),
    ("Maçã", "fruta", 180, 52, 0.3, 14, 0.2),
    ("Laranja", "fruta", 180, 47, 0.9, 11.8, 0.1),
    ("Pera", "fruta", 180, 57, 0.4, 15, 0.1),
    ("Uvas", "fruta", 150, 69, 0.7, 18, 0.2),
    ("Morangos", "fruta", 150, 32, 0.7, 7.7, 0.3),
    ("Melancia", "fruta", 200, 30, 0.6, 7.6, 0.2),
    ("Abacaxi", "fruta", 150, 50, 0.5, 13, 0.1),
    ("Manga", "fruta", 150, 60, 0.8, 15, 0.4),
    ("Kiwi", "fruta", 80, 61, 1.1, 15, 0.5),
    ("Pêssego", "fruta", 150, 39, 0.9, 9.5, 0.1),
    # leguminosas e legumes
    ("Feijão carioca cozido", "leguminosa", 140, 76, 4.8, 13.6, 0.5),
    ("Feijão preto cozido", "leguminosa", 140, 80, 5, 14, 0.5),
    ("Grão-de-bico cozido", "leguminosa", 140, 164, 9, 27, 2.6),
    ("Lentilhas cozidas", "leguminosa", 140, 116, 9, 20, 0.4),
    ("Ervilhas cozidas", "leguminosa", 140, 84, 5, 15, 0.4),
    ("Brócolos cozidos", "legume", 150, 35, 2.8, 7, 0.4),
    ("Espinafres cozidos", "legume", 150, 23, 2.9, 3.6, 0.4),
    ("Couve cozida", "legume", 150, 25, 1.8, 4, 0.3),
    ("Cenoura cozida", "legume", 150, 35, 0.9, 8, 0.2),
    ("Tomate", "legume", 150, 18, 0.9, 3.9, 0.2),
    ("Alface", "legume", 100, 15, 1.4, 2.9, 0.2),
    ("Salada verde c/ tomate", "legume", 120, 25, 1.2, 4.6, 0.2),
    ("Azeite", "gordura", 10, 884, 0, 0, 100),
    # sopas
    ("Sopa de legumes (caseira)", "sopa", 300, 30, 1.5, 5, 0.8),
    ("Caldo verde", "sopa", 300, 48, 2.4, 6, 1.5),
    ("Sopa de pacote (preparada)", "sopa", 250, 55, 2, 7, 2),
    # pratos e sanduíches (curados PT)
    ("Francesinha", "prato", 500, 220, 12, 14, 13),
    ("Bacalhau à brás", "prato", 350, 190, 14, 10, 11),
    ("Bacalhau à Gomes de Sá", "prato", 350, 150, 13, 9, 7),
    ("Arroz de polvo", "prato", 300, 140, 9, 15, 4.5),
    ("Arroz de pato", "prato", 300, 160, 10, 14, 7),
    ("Arroz de marisco", "prato", 300, 130, 9, 14, 4),
    ("Lasanha à bolonhesa", "prato", 300, 135, 6, 12, 6),
    ("Bifana no pão", "sanduíche", 180, 235, 15, 28, 6.5),
    ("Prego no pão", "sanduíche", 200, 245, 17, 26, 8),
    ("Tosta mista", "sanduíche", 120, 280, 13, 29, 12),
    ("Tosta de queijo", "sanduíche", 90, 330, 14, 30, 16),
    ("Hambúrguer completo (pão+carne+queijo)", "prato", 250, 280, 12, 25, 14),
    ("Pastel de nata", "doçaria", 65, 297, 6, 33, 15),
    ("Bolo de arroz", "doçaria", 80, 390, 6, 52, 16),
    ("Sonho", "doçaria", 60, 380, 5, 40, 22),
    # doces, snacks, bebidas
    ("Chocolate ao leite", "doçaria", 30, 535, 7.6, 59, 30),
    ("Chocolate negro 70%", "doçaria", 30, 598, 8, 24, 46),
    ("Açúcar", "doçaria", 10, 387, 0, 100, 0),
    ("Mel", "doçaria", 20, 304, 0.3, 82, 0),
    ("Compota", "doçaria", 100, 150, 0.3, 38, 0.3),
    ("Geleia", "doçaria", 20, 250, 0.3, 61, 0.1),
    ("Bolacha água e sal", "snack", 25, 430, 10, 70, 9),
    ("Amendoim", "snack", 30, 567, 26, 16, 49),
    ("Amêndoa", "snack", 30, 579, 21, 22, 50),
    ("Castanhas/nozes", "snack", 30, 600, 18, 12, 54),
    ("Tremoços", "snack", 50, 119, 10, 9, 3.5),
    ("Azeitonas", "snack", 30, 145, 1, 4, 15),
    ("Pizza mussarela", "prato", 120, 260, 11, 30, 10),
    ("Whey protein", "suplemento", 30, 380, 78, 8, 4),
    ("Barra proteica", "suplemento", 45, 370, 20, 40, 12),
    ("Café preto s/ açúcar", "bebida", 200, 2, 0.1, 0.3, 0),
    ("Café com leite (meio gordo)", "bebida", 150, 44, 2.6, 4, 2.2),
    ("Cappuccino c/ leite", "bebida", 240, 65, 3.4, 6.4, 2.8),
    ("Chá", "bebida", 200, 1, 0, 0.2, 0),
    ("Sumo de laranja natural", "bebida", 200, 45, 0.7, 10, 0.2),
    ("Néctar de laranja", "bebida", 200, 46, 0.4, 11, 0.1),
    ("Refrigerante tipo cola", "bebida", 330, 42, 0, 11, 0),
    ("Cerveja", "bebida", 330, 43, 0.3, 3.6, 0),
    ("Vinho tinto", "bebida", 125, 85, 0.1, 2.6, 0),
    ("Água", "bebida", 500, 0, 0, 0, 0),
]

# categorias que contam como "curado" (pratos/sanduíches/sopas/doçaria)
_CURADAS = {"prato", "sanduíche", "sopa", "doçaria"}


def slug(s: str) -> str:
    import re
    import unicodedata
    s = unicodedata.normalize("NFD", (s or "").lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:60]


def rows() -> list[dict]:
    """Registos normalizados (iguais aos que vão para a tabela foods)."""
    out = []
    for name, category, portion, kcal, protein, carbs, fat in GENERICOS:
        out.append({
            "id": f"|{name}".lower()[:120],  # mesmo esquema do import_supabase.py (brand vazio)
            "name": name,
            "brand": "",
            "category": category,
            "kcal": kcal,
            "protein": protein,
            "carbs": carbs,
            "fat": fat,
            "portion": portion,
            "source": "curado" if category in _CURADAS else "generico",
        })
    return out
