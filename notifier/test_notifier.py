import unittest

from gastos_notifier import eur, message, recipients, should_notify

G = {"name": "Casa", "uids": ["uA", "uB"], "who": {"uA": "mA", "uB": "mB"},
     "members": [{"id": "mA", "name": "Priyank"}, {"id": "mB", "name": "Ana"}]}


class T(unittest.TestCase):
    def test_eur(self):
        self.assertEqual(eur(23.5), "23,50 €")
        self.assertEqual(eur(1234), "1.234,00 €")

    def test_no_se_avisa_a_quien_lo_anade(self):
        self.assertEqual(recipients(G, {"by": "mA", "payerId": "mB"}), ["uB"])
        self.assertEqual(recipients(G, {"payerId": "mB"}), ["uA"])      # antiguo sin `by`: quien pagó

    def test_grupo_antiguo_sin_cuentas(self):
        self.assertEqual(recipients({"members": G["members"]}, {"by": "mA"}), [])

    def test_texto(self):
        m = message(G, {"id": "e1", "by": "mB", "amount": 23.5, "category": "Súper", "place": "Mercadona"})
        self.assertEqual(m["title"], "Casa")
        self.assertEqual(m["body"], "Ana añadió 23,50 € · Súper · Mercadona")
        p = message(G, {"id": "e2", "by": "mA", "amount": 20, "settle": True, "method": "Bizum"})
        self.assertEqual(p["body"], "Priyank registró un pago de 20,00 € por Bizum")

    def test_borrados_no_avisan(self):
        self.assertFalse(should_notify({"amount": 5, "deleted": True}))
        self.assertTrue(should_notify({"amount": 5}))


if __name__ == "__main__":
    unittest.main()
