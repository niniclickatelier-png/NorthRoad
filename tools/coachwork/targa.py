"""Build the Light Ivory 912. Run from the repository with the asset venv."""
from brightwork import *
from greenhouse import greenhouse
from rolling import wheels,interior

if __name__=='__main__':
    body()
    greenhouse()
    bumpers()
    lights()
    badges()
    wheels()
    interior()
    finish()
