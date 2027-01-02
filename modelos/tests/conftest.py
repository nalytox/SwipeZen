"""Datos de juguete: palabras sin sentido que no se parecen a un aviso ni a un perfil."""

import pytest

from comun import esquema


@pytest.fixture
def offer():
    return {
        **dict.fromkeys(esquema.OFFER_FIELDS),
        "title": "tok-a",
        "location": "tok-lugar",
        "comunaCode": "13101",
        "modality": "ONSITE",
        "contractType": "Indefinido",
        "workSchedule": "Completa",
        "experienceLevel": "3 a 5 años",
        "isInclusive": False,
        "category": "Otra",
        "summary": "tok",
        "sectionExperience": "tok-a",
        "sectionProfile": "tok-b\ntok-c",
        "sectionResponsibilities": "tok",
    }


@pytest.fixture
def profile():
    return {
        **dict.fromkeys(esquema.PROFILE_FIELDS),
        "firstName": "tok-nombre",
        "lastName": "tok-apellido",
        "profession": "tok-a",
        "skills": ["tok-b"],
        "experiences": [
            {
                "company": "tok-empresa",
                "position": "tok-a",
                "startDate": "2020-01-01",
                "endDate": "2022-12-31",
                "description": None,
            }
        ],
        "educations": [],
    }
