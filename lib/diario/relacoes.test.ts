import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { canonica, chaveRelacao, familia, relacoesDaPagina, temFamilia, validarRelacao, vistaDe, voltaDe, type Relacao } from "./relacoes.ts";

let n = 0;
const r = (deId: string, ida: string, paraId: string, volta?: string): Relacao => {
  const c = canonica({ deId, paraId, ida, volta });
  return { id: `r${++n}`, ...c };
};

describe("relações: uma linha só, lida dos dois lados", () => {
  it("'filho(a) de' é guardado como 'pai/mãe de' no sentido do catálogo", () => {
    const c = canonica({ deId: "luffy", paraId: "dragon", ida: "filho(a) de" });
    assert.deepEqual(c, { deId: "dragon", paraId: "luffy", ida: "pai/mãe de", volta: "filho(a) de" });
  });

  it("as duas formas da mesma relação têm a mesma chave", () => {
    assert.equal(
      chaveRelacao({ deId: "dragon", paraId: "luffy", ida: "pai/mãe de" }),
      chaveRelacao({ deId: "luffy", paraId: "dragon", ida: "Filho(a) de" }),
    );
  });

  it("simétrica não depende de quem escreveu primeiro", () => {
    assert.equal(chaveRelacao({ deId: "a", paraId: "b", ida: "aliado de" }), chaveRelacao({ deId: "b", paraId: "a", ida: "aliado de" }));
    assert.equal(canonica({ deId: "b", paraId: "a", ida: "aliado de" }).deId, "a");
  });

  it("relação livre com volta escrita: os dois sentidos dão a mesma chave", () => {
    const k1 = chaveRelacao({ deId: "a", paraId: "b", ida: "deve dinheiro a", volta: "credor de" });
    const k2 = chaveRelacao({ deId: "b", paraId: "a", ida: "credor de", volta: "deve dinheiro a" });
    assert.equal(k1, k2);
  });

  it("relação livre sem volta lê igual dos dois lados", () => {
    assert.equal(voltaDe("encontrou"), "encontrou");
    assert.equal(voltaDe("pertence a"), "dono de");
  });

  it("validação: mesma página, verbo vazio e duplicada", () => {
    const existentes = [r("merry", "pertence a", "chapeu")];
    assert.equal(validarRelacao({ deId: "a", paraId: "a", ida: "aliado de" }, []), "mesma-pagina");
    assert.equal(validarRelacao({ deId: "a", paraId: "b", ida: "   " }, []), "verbo-vazio");
    assert.equal(validarRelacao({ deId: "chapeu", paraId: "merry", ida: "dono de" }, existentes), "duplicada");
    assert.equal(validarRelacao({ deId: "chapeu", paraId: "merry", ida: "criou" }, existentes), null);
  });

  it("vista de cada lado usa o verbo certo e o grupo do catálogo", () => {
    const rel = r("merry", "pertence a", "chapeu");
    assert.deepEqual(vistaDe(rel, "merry"), { relacaoId: rel.id, outroId: "chapeu", verbo: "pertence a", grupo: "Pertencimento" });
    assert.equal(vistaDe(rel, "chapeu")?.verbo, "dono de");
    assert.equal(vistaDe(rel, "outro"), null);
  });

  it("relações da página saem agrupadas na ordem dos grupos", () => {
    const rels = [r("zoro", "aliado de", "luffy"), r("luffy", "membro de", "chapeu"), r("dragon", "pai/mãe de", "luffy")];
    assert.deepEqual(
      relacoesDaPagina("luffy", rels).map((g) => g.grupo),
      ["Família", "Pertencimento", "Pessoas"],
    );
  });
});

describe("família deduzida", () => {
  const rels = [
    r("garp", "pai/mãe de", "dragon"),
    r("dragon", "pai/mãe de", "luffy"),
    r("dragon", "pai/mãe de", "sabo2"),
    r("luffy", "irmão(ã) de", "ace"),
    r("garp", "pai/mãe de", "tio"),
    r("luffy", "pai/mãe de", "filho"),
    r("filho", "pai/mãe de", "neto"),
    r("luffy", "cônjuge de", "esposa"),
  ];

  it("avós, pais, tios, irmãos escritos e de sangue, filhos, netos", () => {
    const f = familia("luffy", rels);
    assert.deepEqual(f.avos, ["garp"]);
    assert.deepEqual(f.pais, ["dragon"]);
    assert.deepEqual(f.tios, ["tio"]);
    assert.deepEqual(f.irmaos, ["ace"]);
    assert.deepEqual(f.irmaosDeSangue, ["sabo2"]);
    assert.deepEqual(f.filhos, ["filho"]);
    assert.deepEqual(f.netos, ["neto"]);
    assert.deepEqual(f.conjuges, ["esposa"]);
  });

  it("relação escrita do lado do filho ('filho(a) de') conta igual", () => {
    const f = familia("x", [{ id: "q", deId: "x", paraId: "p", ida: "filho(a) de", volta: "pai/mãe de" }]);
    assert.deepEqual(f.pais, ["p"]);
  });

  it("ninguém aparece em duas gerações, mesmo com dados contraditórios", () => {
    // "pai" também escrito como irmão do avô: continua só como pai.
    const f = familia("eu", [r("pai", "pai/mãe de", "eu"), r("avo", "pai/mãe de", "pai"), r("avo", "pai/mãe de", "eu")]);
    assert.deepEqual(f.pais.sort(), ["avo", "pai"]);
    assert.ok(!f.avos.includes("avo"));
  });

  it("sem relações de família não há árvore", () => {
    assert.equal(temFamilia(familia("sozinho", rels)), false);
  });
});
