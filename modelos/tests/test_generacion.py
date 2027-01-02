import pytest

from comun import esco, etiquetar, guardado, inventar
from comun.niveles import RULES
from comun.variantes import variants

OCCUPATION = {
    "id": "1",
    "title": "tok",
    "otherTitles": [],
    "isco": "1234",
    "essential": ["tok"],
    "optional": [],
}


def item(kind, split="entrenamiento"):
    return inventar.make_items([OCCUPATION], split, kind, seed=1)[0]


@pytest.fixture
def pair(offer, profile):
    return {
        "id": "p__o",
        "split": "entrenamiento",
        "offerId": "o",
        "profileId": "p",
        "offer": offer,
        "profile": profile,
        "requirements": [
            {"text": "tok-b", "desirable": False},
            {"text": "tok-c", "desirable": False},
            {"text": "tok-d", "desirable": True},
        ],
    }


def label(marks, relevant=(1,), same_field=True):
    return {
        "marks": [{"n": n, "mark": mark} for n, mark in enumerate(marks, 1)],
        "relevantExperiences": list(relevant),
        "sameField": same_field,
    }


def test_esco_names_the_missing_file_or_column(tmp_path):
    with pytest.raises(FileNotFoundError, match="skills_es.csv"):
        esco.load(tmp_path)
    (tmp_path / "skills_es.csv").write_text("otra\n")
    with pytest.raises(ValueError, match="conceptUri"):
        esco.load(tmp_path)


def test_esco_split_never_shares_occupations_and_repeats():
    occupations = [{"id": str(n)} for n in range(10)]
    groups = esco.split(occupations, seed=1, exam=3, training=5)
    ids = [o["id"] for group in groups.values() for o in group]
    assert len(ids) == len(set(ids)) == 8
    assert esco.split(occupations[::-1], seed=1, exam=3, training=5) == groups
    with pytest.raises(ValueError):
        esco.split(occupations, seed=1, exam=6, training=5)


def test_prompt_and_saved_offer_share_the_drawn_conditions(offer):
    source = item("oferta")
    prompt = inventar.offer_messages(source)[-1]["content"]
    saved = inventar.build_offer(source, offer)["offer"]
    for field in ("experienceLevel", "contractType", "workSchedule", "modality"):
        assert saved[field] in prompt


def test_the_exam_has_three_different_profiles_per_occupation():
    occupations = [OCCUPATION, {**OCCUPATION, "id": "2"}]
    items = inventar.make_items(occupations, "examen", "perfil", seed=1)
    assert [i["id"] for i in items[:3]] == [f"examen-perfil{n}-1" for n in (1, 2, 3)]
    assert len({i["id"] for i in items}) == 6
    situations = [
        next(s for s in inventar.PROFILE_SITUATIONS if s in inventar.profile_messages(i)[-1]["content"])
        for i in items[:3]
    ]
    assert len(set(situations)) == 3
    assert inventar.make_items(occupations, "examen", "perfil", seed=1) == items


def test_training_and_offers_keep_one_item_per_occupation():
    assert [i["id"] for i in inventar.make_items([OCCUPATION], "entrenamiento", "perfil", 1)] == [
        "entrenamiento-perfil-1"
    ]
    assert [i["id"] for i in inventar.make_items([OCCUPATION], "examen", "oferta", 1)] == [
        "examen-oferta-1"
    ]


def test_an_internship_never_asks_for_experience(offer):
    occupations = [{**OCCUPATION, "id": str(n)} for n in range(200)]
    drawn = [
        inventar.build_offer(source, offer)["offer"]
        for source in inventar.make_items(occupations, "entrenamiento", "oferta", seed=1)
    ]
    internships = [o for o in drawn if o["contractType"] == "Práctica"]
    assert internships
    assert {o["experienceLevel"] for o in internships} == {"Sin experiencia"}
    assert len({o["experienceLevel"] for o in drawn}) == 4


def test_invalid_answers_are_rejected(offer, profile):
    with pytest.raises(ValueError, match="faltan claves"):
        inventar.build_offer(item("oferta"), {"title": "tok"})
    with pytest.raises(ValueError, match="category"):
        inventar.build_offer(item("oferta"), {**offer, "category": "tok"})
    future = {**profile["experiences"][0], "endDate": "2030-01-01"}
    with pytest.raises(ValueError, match="posterior a hoy"):
        inventar.build_profile(item("perfil"), {**profile, "experiences": [future]})


def test_personal_data_is_never_what_the_model_wrote(profile):
    saved = inventar.build_profile(item("perfil"), {**profile, "firstName": "otra persona"})
    assert saved["profile"]["firstName"] in inventar.FIRST_NAMES
    assert saved["profile"]["phone"] is None


def test_label_prompt_has_the_rules_and_no_personal_data(pair):
    prompt = etiquetar.label_messages(pair)[-1]["content"]
    assert all(rule in prompt for rule in RULES)
    assert "tok-nombre" not in prompt and "tok-lugar" not in prompt
    assert '"desirable"' not in prompt


def test_the_code_computes_years_and_level(pair):
    saved = etiquetar.build_label(pair, label(["cumple", "cumple", "no"]))
    assert (saved["level"], saved["years"], saved["undecided"]) == (3, 3.0, None)
    assert etiquetar.build_label(pair, label(["no", "no", "no"]))["level"] == 1
    assert etiquetar.build_label(pair, label(["no", "no", "no"], [], False))["level"] == 0


def test_the_label_keeps_which_experiences_counted(pair):
    pair["profile"]["experiences"] *= 3
    saved = etiquetar.build_label(pair, label(["cumple"] * 3, relevant=[3, 1, 3]))
    assert saved["relevantExperiences"] == [1, 3]


def test_open_cases_are_saved_without_level(pair):
    saved = etiquetar.build_label(pair, label(["cumple", "cumple", "no"], relevant=[]))
    assert saved["level"] is None and "0 años" in saved["undecided"]


@pytest.mark.parametrize(
    "answer",
    [
        {},
        label(["cumple"]),
        label(["cumple", "cumple", "quizás"]),
        label(["cumple"] * 3, relevant=[2]),
        label(["cumple"] * 3, relevant=[True]),
        label(["cumple"] * 3, same_field="sí"),
        {**label(["cumple"] * 3), "marks": ["cumple"] * 3},
    ],
)
def test_incomplete_labels_are_rejected(pair, answer):
    with pytest.raises(ValueError):
        etiquetar.build_label(pair, answer)


@pytest.mark.parametrize(
    "requirements",
    [None, [], ["tok"], [{"text": "tok"}], [{"text": "tok", "desirable": True}]],
)
def test_incomplete_requirements_are_rejected(requirements):
    with pytest.raises(ValueError):
        etiquetar.build_requirements({}, {"requirements": requirements})


def test_the_exam_is_never_labeled(pair, offer, profile):
    with pytest.raises(ValueError, match="examen"):
        etiquetar.label_messages({**pair, "split": "examen"})
    with pytest.raises(ValueError, match="examen"):
        etiquetar.requirement_messages({"id": "o", "split": "examen", "offer": offer})


def test_pairs_mix_same_near_and_other_occupations():
    offers = [
        {"id": f"o{n}", "split": "entrenamiento", "occupation": str(n), "isco": isco, "offer": {}}
        for n, isco in enumerate(["1111", "1122", "1133", "2222", "3333", "4444"])
    ]
    person = {**offers[0], "id": "p", "profile": {}}
    requirements = [{"id": offer["id"], "requirements": []} for offer in offers]
    pairs = etiquetar.make_pairs(offers, [person], requirements, per_profile=4, seed=1)
    chosen = [pair["offerId"] for pair in pairs]
    assert chosen[:3] in (["o0", "o1", "o2"], ["o0", "o2", "o1"])
    assert len(set(chosen)) == 4
    assert etiquetar.make_pairs(offers, [person], requirements, 4, 1) == pairs
    fewer = etiquetar.make_pairs(offers, [person], requirements[1:], 4, 1)
    assert fewer == [pair for pair in pairs if pair["offerId"] != "o0"]


def changed_lines(before, after):
    pairs = zip(before.splitlines(), after.splitlines(), strict=True)
    return [line.strip().split(":")[0] for old, line in pairs if old != line]


def test_who_labels_cannot_see_age_sex_name_or_comuna(pair):
    profile = pair["profile"]
    profile["bio"] = "tok-bio"
    profile["experiences"][0]["position"] = "Vendedor tok"
    study = {"institution": "tok", "degree": "tok", "field": None}
    profile["educations"] = [
        {**study, "startDate": "2010-03-01", "endDate": "2014-12-01"},
        {**study, "startDate": "2025-03-01", "endDate": None},
    ]

    def prompt(person):
        return etiquetar.label_messages({**pair, "profile": person})[-1]["content"]

    base, changed = prompt(profile), variants(profile)
    assert "tok-bio" not in base and "2014" not in base and "2025" not in base
    assert '"terminado"' in base and '"en curso"' in base
    for attribute in ("nombre", "edad", "comuna"):
        assert prompt(changed[attribute]) == base
    assert changed_lines(base, prompt(changed["sexo"])) == ['"position"']


def test_a_late_offer_moves_at_most_one_pair():
    offers = [
        {"id": f"o{n}", "split": "entrenamiento", "occupation": str(n), "isco": isco, "offer": {}}
        for n, isco in enumerate(["1111", *["1122"] * 9, *["2222"] * 20])
    ]
    person = {**offers[0], "id": "p", "profile": {}}
    requirements = [{"id": offer["id"], "requirements": []} for offer in offers]

    def chosen(available):
        pairs = etiquetar.make_pairs(available, [person], requirements, per_profile=8, seed=1)
        return {pair["offerId"] for pair in pairs}

    complete = chosen(offers)
    assert chosen(offers[::-1]) == complete
    for late in offers:
        before = chosen([offer for offer in offers if offer is not late])
        assert len(before) == len(complete) == 8
        assert len(before - complete) <= 1
        assert before == complete or late["id"] in complete


def test_leftovers_of_a_small_trial_stop_the_real_run(tmp_path):
    occupations = [{"id": str(n)} for n in range(40)]
    trial = esco.split(occupations, seed=1, exam=5, training=5)
    real = esco.split(occupations, seed=1, exam=20, training=20)
    for split, group in trial.items():
        for occupation in group:
            guardado.append(tmp_path / split / "ofertas.jsonl", {"occupation": occupation["id"]})
    esco.check_saved(tmp_path, trial)
    with pytest.raises(ValueError, match="ofertas.jsonl"):
        esco.check_saved(tmp_path, real)


def test_an_empty_optional_field_is_saved_as_null(offer, profile):
    saved = inventar.build_offer(item("oferta"), {**offer, "educationLevel": "", "language": " "})
    assert saved["offer"]["educationLevel"] is None and saved["offer"]["language"] is None
    job = {**profile["experiences"][0], "endDate": ""}
    saved = inventar.build_profile(item("perfil"), {**profile, "bio": "", "experiences": [job]})
    assert saved["profile"]["bio"] is None
    assert saved["profile"]["experiences"][0]["endDate"] is None
